const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/ai-retry");

const noSleep = () => Promise.resolve();
const err = (props, msg = "boom") => Object.assign(new Error(msg), props);

test("transient: no answer, a stall and busy or erroring servers are retried; refusals and stops aren't", () => {
  assert.equal(R.transient(err({ network: true })), true);
  assert.equal(R.transient(new TypeError("Failed to fetch")), true);
  assert.equal(R.transient(err({ stalled: true })), true);
  for (const status of [408, 429, 500, 502, 503]) assert.equal(R.transient(err({ status })), true, String(status));
  for (const status of [400, 401, 403, 404, 413]) assert.equal(R.transient(err({ status })), false, String(status));
  assert.equal(R.transient(R.stopped()), false);
  assert.equal(R.transient(new Error("plain")), false);
});

test("withRetry: a busy server is tried again after each wait, then it gives up", async () => {
  const waits = [];
  const notes = [];
  let calls = 0;
  await assert.rejects(R.withRetry(() => { calls++; throw err({ status: 503 }, "busy"); },
    { sleep: ms => { waits.push(ms); return Promise.resolve(); }, onRetry: t => notes.push(t) }), /busy/);
  assert.equal(calls, 3);
  assert.deepEqual(waits, R.DELAYS);
  assert.equal(notes.length, 2);
  calls = 0;
  const out = await R.withRetry(() => { if (++calls < 2) throw err({ network: true }); return "ok"; }, { sleep: noSleep });
  assert.equal(out, "ok");
});

test("withRetry: a reply that isn't JSON is asked for once more, with the bad reply and a note", async () => {
  const seen = [];
  const base = [{ role: "user", content: "Give JSON" }];
  const out = await R.withRetry((n, messages) => {
    seen.push(messages);
    if (n === 1) throw err({ badJson: true, reply: "Sure! {oops" });
    return { ok: true };
  }, { messages: base, sleep: noSleep });
  assert.deepEqual(out, { ok: true });
  assert.equal(seen[0], base);
  assert.equal(seen[1].length, 3);
  assert.equal(seen[1][1].content, "Sure! {oops");
  assert.match(seen[1][2].content, /only the JSON object/);
  // Only once
  let calls = 0;
  await assert.rejects(R.withRetry(() => { calls++; throw err({ badJson: true }); }, { sleep: noSleep }));
  assert.equal(calls, 2);
});

test("withRetry: a stop or a refusal isn't retried", async () => {
  let calls = 0;
  await assert.rejects(R.withRetry(() => { calls++; throw R.stopped(); }, { sleep: noSleep }), e => R.isStop(e));
  await assert.rejects(R.withRetry(() => { calls++; throw err({ status: 400 }); }, { sleep: noSleep }));
  assert.equal(calls, 2);
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(R.withRetry(() => "never", { signal: ac.signal }), e => R.isStop(e));
});

test("withRetry: stopping during a wait ends it at once", async () => {
  const ac = new AbortController();
  const p = R.withRetry(() => { throw err({ status: 503 }); }, { signal: ac.signal, delays: [60000] });
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(p, e => R.isStop(e));
});

function fakeReader(chunks, { hang = false } = {}) {
  let i = 0;
  let cancelled = false;
  return {
    get cancelled() { return cancelled; },
    read() {
      if (i < chunks.length) return Promise.resolve({ done: false, value: chunks[i++] });
      if (hang) return new Promise(() => {});
      return Promise.resolve({ done: true });
    },
    cancel() { cancelled = true; return Promise.resolve(); }
  };
}

test("readWithStall: passes chunks through, and gives up (cancelling the stream) when nothing comes", async () => {
  const got = [];
  for await (const v of R.readWithStall(fakeReader(["a", "b"]), { firstMs: 50, betweenMs: 50 })) got.push(v);
  assert.deepEqual(got, ["a", "b"]);
  const r = fakeReader(["a"], { hang: true });
  const seen = [];
  await assert.rejects((async () => { for await (const v of R.readWithStall(r, { firstMs: 1000, betweenMs: 30 })) seen.push(v); })(), e => e.stalled === true);
  assert.deepEqual(seen, ["a"]);
  assert.equal(r.cancelled, true);
  // A stop while it waits
  const ac = new AbortController();
  const p = (async () => { for await (const _ of R.readWithStall(fakeReader([], { hang: true }), { firstMs: 60000, signal: ac.signal })) { /* none */ } })();
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(p, e => R.isStop(e));
});

test("sseText: reads every line, including a last one with no newline after it", () => {
  const sse = R.sseText();
  const line = c => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}`;
  let text = sse.push(line("{\"a\":") + "\n" + line("1") + "\n" + line("}").slice(0, 10));
  text += sse.push(line("}").slice(10));
  text += sse.end();
  assert.equal(text, "{\"a\":1}");
  assert.equal(R.sseText().push("data: [DONE]\n: comment\n"), "");
});
