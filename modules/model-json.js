// Shared module: ModelJSON
// Reads the JSON in an AI model's reply. Small local models often wrap it in thinking, prose or a code fence,
// leave a trailing comma, put a real line break inside a string, use curly quotes, add // comments, or run out
// of room and stop mid-reply. parse() finds the JSON and repairs those, keeping string text exactly as written
// (a line break inside a string stays a line break). A reply cut off mid-list keeps the items that finished.
// Dual-format, no DOM code: require()d by tests, imported in the browser (sets window.ModelJSON);
// parse-model-json.js is the window.parseModelJSON the app calls.

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ModelJSON = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** The reply without reasoning-model thinking (<think>…</think>, or everything up to a lone closing tag) */
  function withoutThinking(text) {
    return String(text == null ? "" : text)
      .replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "")
      .replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, "");
  }

  /** The inside of the first ``` fence when there is one, else the text */
  function unfenced(text) {
    const m = /```[a-zA-Z]*[ \t]*\r?\n?([\s\S]*?)(?:```|$)/.exec(text);
    return m && /[{[]/.test(m[1]) ? m[1] : text;
  }

  const OPEN = { "{": "}", "[": "]" };

  /**
   * One pass over the text from its first { or [: returns the JSON text with repairs, and where it ended.
   * { json, complete } — complete is false when the reply stopped before the JSON closed; then json is cut back
   * to the last finished item and closed, or is null when nothing finished.
   */
  function scan(text) {
    const start = text.search(/[{[]/);
    if (start < 0) return { json: null, complete: false };
    let out = "";
    const stack = [];
    let inString = false, closer = "", escaped = false;
    // After the last item that finished inside an array: a reply cut off later keeps whole items only, never half an object
    let safe = null;   // { at: out.length, closers }
    const markSafe = () => { safe = { at: out.length, closers: stack.slice().reverse().join("") }; };
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) { out += ch; escaped = false; continue; }
        if (ch === "\\") { out += ch; escaped = true; continue; }
        if (ch === closer) { out += '"'; inString = false; continue; }
        if (ch === '"') { out += '\\"'; continue; }              // a straight quote inside a curly-quoted string
        if (ch === "\n") { out += "\\n"; continue; }
        if (ch === "\r") { out += "\\r"; continue; }
        if (ch === "\t") { out += "\\t"; continue; }
        if (ch < " ") continue;
        out += ch;
        continue;
      }
      if (ch === '"' || ch === "“" || ch === "”") { inString = true; closer = ch === '"' ? '"' : "”"; out += '"'; continue; }
      if (ch === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
      if (ch === "/" && text[i + 1] === "*") { const end = text.indexOf("*/", i + 2); i = end < 0 ? text.length : end + 1; continue; }
      if (OPEN[ch]) { stack.push(OPEN[ch]); out += ch; continue; }
      if (ch === "}" || ch === "]") {
        out = out.replace(/,\s*$/, "");                           // trailing comma
        if (stack[stack.length - 1] !== ch) break;                // stray closer: stop here
        stack.pop();
        out += ch;
        if (!stack.length) return { json: out, complete: true };
        if (stack[stack.length - 1] === "]") markSafe();
        continue;
      }
      if (ch === ",") {
        // a finished string, number or literal before this comma is a finished item of the array
        if (stack[stack.length - 1] === "]") markSafe();
        out += ch;
        continue;
      }
      out += ch;
    }
    if (!safe) return { json: null, complete: false };
    const cut = out.slice(0, safe.at).replace(/,\s*$/, "").replace(/,?\s*"[^"]*"\s*:\s*$/, "");
    return { json: cut + safe.closers, complete: false };
  }

  /** The first JSON object or array in the text, repaired, or null; { value, complete } */
  function read(text) {
    const plain = withoutThinking(text).trim();
    const bodies = [...new Set([plain, unfenced(plain).trim()])];   // as sent first: a string may itself hold ```
    for (const body of bodies) { try { return { value: JSON.parse(body), complete: true }; } catch { /* next */ } }
    for (const body of bodies.reverse()) {
      const s = scan(body);
      if (s.json == null) continue;
      try { return { value: JSON.parse(s.json), complete: s.complete }; } catch { /* next */ }
    }
    return null;
  }

  /** The reply's JSON value; throws a SyntaxError when there is none */
  function parse(text) {
    const r = read(text);
    if (r) return r.value;
    const body = unfenced(withoutThinking(text)).trim();
    JSON.parse(body);   // throws the parser's own message
    throw new SyntaxError("No JSON found in the reply");
  }

  /** The first {…} or […] in the text, as text (repaired), or the text itself when there is none */
  function firstJSON(text) {
    const s = scan(String(text == null ? "" : text));
    return s.json == null ? String(text == null ? "" : text) : s.json;
  }

  return { parse, read, firstJSON, withoutThinking };
});
