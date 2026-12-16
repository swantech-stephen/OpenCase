// Shared module: AiRetry
// Keeps one AI call from failing a whole job over a hiccup. A dropped connection, a busy or erroring server
// (HTTP 408, 429, 5xx) or a model that stops sending mid-reply is tried again after a short wait; a reply that
// isn't valid JSON is asked for once more, with the model told what was wrong. A request the server refuses
// outright (bad request, signed out, too large) or one the user stopped is not retried. Pure logic, no DOM:
// stream-fetch-json.js and cloud-fetch-json.js use it as window.AiRetry, tests via require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AiRetry = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DELAYS = [1500, 4000];          // waits before the 2nd and 3rd tries
  const FIRST_TOKEN_MS = 300000;        // a big prompt on a slow computer can take minutes before the first word
  const BETWEEN_TOKENS_MS = 90000;      // once it's writing, this long with nothing new means it's stuck

  /** An error that marks the user stopping the work: never retried, never reported as a failure. */
  function stopped(message = "Stopped.") {
    const err = new Error(message);
    err.name = "AbortError";
    err.stopped = true;
    return err;
  }
  const isStop = err => !!err && (err.stopped === true || err.name === "AbortError");

  /** Whether trying again might work: no answer, a stall, or a server that's busy or erroring. */
  function transient(err) {
    if (!err || isStop(err)) return false;
    if (err.stalled) return true;
    const s = Number(err.status);
    if (s) return s === 408 || s === 429 || s >= 500;
    return err.network === true || err.name === "TypeError";
  }

  /** Whether the model answered but not with JSON we can read (worth one more ask). */
  const badJson = err => !!err && (err.badJson === true || err.name === "SyntaxError");

  /**
   * The messages for a second ask after a reply that wasn't valid JSON: the bad reply (cut short), then a
   * note saying only the JSON is wanted.
   */
  function jsonNudge(messages, reply, note = "") {
    const text = String(reply || "").trim();
    return [
      ...(Array.isArray(messages) ? messages : []),
      { role: "assistant", content: text.length > 4000 ? text.slice(0, 4000) + "…" : (text || "(empty reply)") },
      { role: "user", content: note || "That reply wasn't valid JSON, so it couldn't be read. Reply again with only the JSON object the instructions ask for: no other text, no Markdown fences, every string closed and quotes inside strings escaped." }
    ];
  }

  /**
   * Runs `attempt(n, messages)` until it works. Transient errors are tried again after DELAYS (so up to three
   * tries); a bad-JSON error is asked again once with jsonNudge. `onRetry(text)` reports each retry.
   * `sleep(ms, signal)` and `signal` let the user stop it during a wait.
   */
  async function withRetry(attempt, { messages = [], delays = DELAYS, onRetry = () => {}, sleep = defaultSleep, signal = null } = {}) {
    let msgs = messages;
    let waits = 0;
    let nudged = false;
    for (let n = 1; ; n++) {
      if (signal && signal.aborted) throw stopped();
      try {
        return await attempt(n, msgs);
      } catch (err) {
        if (isStop(err) || (signal && signal.aborted)) throw isStop(err) ? err : stopped();
        if (badJson(err) && !nudged) {
          nudged = true;
          onRetry(err.schemaNote ? "The reply didn't match what was asked for; asking again with what was wrong" : "The reply wasn't valid JSON; asking again");
          msgs = jsonNudge(messages, err.reply, err.schemaNote || "");
          continue;
        }
        // Asked again and still not a perfect fit: the repaired first reading is better than nothing (#556)
        if (badJson(err) && nudged && err.fallback !== undefined) return err.fallback;
        if (transient(err) && waits < delays.length) {
          const ms = delays[waits++];
          onRetry(`${err.message || "AI error"}; trying again in ${Math.round(ms / 1000)}s`);
          await sleep(ms, signal);
          continue;
        }
        throw err;
      }
    }
  }

  function defaultSleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) signal.addEventListener("abort", () => { clearTimeout(t); reject(stopped()); }, { once: true });
    });
  }

  /**
   * Reads a stream's chunks, failing with a `stalled` error when nothing arrives for too long: `firstMs` before
   * the first chunk, `betweenMs` after. Cancels the stream when it gives up, which frees the server.
   */
  async function* readWithStall(reader, { firstMs = FIRST_TOKEN_MS, betweenMs = BETWEEN_TOKENS_MS, signal = null } = {}) {
    let first = true;
    for (;;) {
      const ms = first ? firstMs : betweenMs;
      let timer;
      let onAbort;
      const gate = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`The model stopped responding (nothing for ${Math.round(ms / 1000)}s).`);
          err.stalled = true;
          reject(err);
        }, ms);
        if (signal) { onAbort = () => reject(stopped()); signal.addEventListener("abort", onAbort, { once: true }); }
      });
      let step;
      try {
        step = await Promise.race([reader.read(), gate]);
      } catch (err) {
        try { await reader.cancel(); } catch { /* already closed */ }
        throw err;
      } finally {
        clearTimeout(timer);
        if (signal && onAbort) signal.removeEventListener("abort", onAbort);
      }
      if (step.done) return;
      first = false;
      yield step.value;
    }
  }

  /**
   * The text of an OpenAI-style server-sent-event stream, fed chunk by chunk: `push(text)` takes the next piece
   * and returns the new words, `end()` reads whatever is left (a last line with no newline after it).
   */
  function sseText() {
    let buffer = "";
    const line = l => {
      const t = l.trim();
      if (!t.startsWith("data:")) return "";
      const data = t.replace(/^data:\s*/, "");
      if (!data || data === "[DONE]") return "";
      try {
        const chunk = JSON.parse(data);
        const c = chunk.choices && chunk.choices[0];
        return (c && c.delta && c.delta.content) || (c && c.message && c.message.content) || "";
      } catch { return ""; }
    };
    return {
      push(text) {
        buffer += text;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        return lines.map(line).join("");
      },
      end() { const rest = buffer; buffer = ""; return line(rest); }
    };
  }

  return { DELAYS, FIRST_TOKEN_MS, BETWEEN_TOKENS_MS, stopped, isStop, transient, badJson, jsonNudge, withRetry, readWithStall, sseText };
});
