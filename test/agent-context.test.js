const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/agent-context");

const run = (n, each = 6000) => {
  const t = [{ role: "system", content: "RULES " + "s".repeat(3000) }, { role: "user", content: "Check every exhibit." }];
  for (let i = 0; i < n; i++) {
    t.push({ role: "assistant", content: null, tool_calls: [{ id: `c${i}`, function: { name: "read_pages", arguments: "{}" } }] });
    t.push({ role: "tool", name: "read_pages", tool_call_id: `c${i}`, content: `page ${i} ` + "r".repeat(each) });
  }
  return t;
};

test("a conversation that fits is sent as it is", () => {
  const t = run(2);
  const f = A.fit(t, 100000);
  assert.equal(f.thread, t);
  assert.equal(f.shortened, 0);
  assert.equal(A.fit(t, 0).thread, t);
});

test("old tool results give way first; the instructions, the request and the newest results stay whole", () => {
  const t = run(8);
  const budget = A.budget(8192, []);
  const f = A.fit(t, budget);
  assert.ok(A.size(f.thread) <= budget);
  assert.equal(f.thread[0].content, t[0].content);
  assert.equal(f.thread[1].content, t[1].content);
  assert.equal(f.thread[f.thread.length - 1].content, t[t.length - 1].content);
  assert.ok(f.thread[3].content.startsWith("page 0 "));
  assert.match(f.thread[3].content, /earlier read_pages result was dropped to save room; call the tool again/);
  // Calls and results still pair up, and the run's own thread is untouched
  assert.equal(f.thread.length, t.length);
  assert.equal(f.thread[3].tool_call_id, "c0");
  assert.equal(t[3].content.length, 6007);
});

test("when old results aren't enough, new ones and then a huge summary give way too", () => {
  const t = run(3, 30000);
  const f = A.fit(t, 12000);
  assert.ok(A.size(f.thread) <= 12000);
  const big = [{ role: "system", content: "HEAD " + "x".repeat(60000) + " TAIL" }, { role: "user", content: "hi" }];
  const g = A.fit(big, 10000);
  assert.ok(A.size(g.thread) <= 10000);
  assert.ok(g.thread[0].content.startsWith("HEAD ") && g.thread[0].content.endsWith(" TAIL"));
  assert.match(g.thread[0].content, /part left out to fit the model's context/);
  assert.equal(g.thread[1].content, "hi");
});

test("the budget leaves room for the tools and the reply, and is 0 when the context isn't known", () => {
  assert.equal(A.budget(0, []), 0);
  assert.equal(A.budget(undefined, []), 0);
  const tools = [{ type: "function", function: { name: "x", description: "d".repeat(5000), parameters: {} } }];
  assert.ok(A.budget(8192, tools) < A.budget(8192, []) - 4900);
  assert.equal(A.budget(1024, tools), A.MIN_BUDGET);
});

test("an overflow error is told apart from other failures, and LM Studio's model list gives the loaded context", () => {
  assert.ok(A.isOverflow({ message: "AI model returned HTTP 400", body: "Trying to keep the first 9000 tokens when context the overflows. However, the model is loaded with context length of only 4096 tokens" }));
  assert.ok(A.isOverflow({ message: "This model's maximum context length is 8192 tokens" }));
  assert.ok(!A.isOverflow({ message: "AI model returned HTTP 500" }));
  assert.ok(!A.isOverflow(null));
  const models = { data: [{ id: "other", state: "not-loaded", max_context_length: 32768 }, { id: "google/gemma-4-e4b", state: "loaded", loaded_context_length: 8192, max_context_length: 131072 }] };
  assert.equal(A.tokensFromModels(models, "google/gemma-4-e4b"), 8192);
  assert.equal(A.tokensFromModels({ data: [{ id: "google/gemma-4-e4b" }] }, "google/gemma-4-e4b"), 0);
  assert.equal(A.tokensFromModels(null, "x"), 0);
});

test("the case summary gets about a third of a small model's context, and the usual size otherwise", () => {
  assert.equal(A.caseBudget(0), 40000);
  assert.equal(A.caseBudget(131072), 40000);
  assert.ok(A.caseBudget(8192) > 7000 && A.caseBudget(8192) < 8500);
  assert.equal(A.caseBudget(2048), 3000);
});

test("a long run folds its oldest steps into a note in the instructions, keeping pairs valid (#593)", () => {
  const AC = require("../modules/agent-context");
  const thread = [{ role: "system", content: "You are the agent." }, { role: "user", content: "Find the dated events in Exhibit 2." }];
  for (let i = 1; i <= 30; i++) {
    thread.push({ role: "assistant", content: null, tool_calls: [{ id: `c${i}`, type: "function", function: { name: "read_pages", arguments: JSON.stringify({ document: "Exhibit 2", pages: [i] }) } }] });
    thread.push({ role: "tool", tool_call_id: `c${i}`, content: `Page ${i}: ${"words ".repeat(400)}` });
  }
  const budget = AC.budget(4096, []);
  const out = AC.fit(thread, budget);
  assert.ok(AC.size(out.thread) <= budget, `${AC.size(out.thread)} > ${budget}`);
  assert.ok(out.folded > 10, `folded ${out.folded}`);
  assert.match(out.thread[0].content, /Earlier steps of this run, folded/);
  assert.match(out.thread[0].content, /- read_pages \{"document":"Exhibit 2","pages":\[1\]\} → Page 1: words/);
  assert.equal(out.thread[1].content, "Find the dated events in Exhibit 2.");
  // Every tool result still follows the assistant message that called it
  out.thread.forEach((m, i) => {
    if (m.role !== "tool") return;
    let j = i - 1;
    while (out.thread[j].role === "tool") j--;
    assert.ok(out.thread[j].tool_calls.some(c => c.id === m.tool_call_id), `orphan result ${m.tool_call_id}`);
  });
  // The newest steps are kept whole
  assert.equal(out.thread.at(-1).tool_call_id, "c30");
  assert.ok(out.thread.at(-1).content.length > 2000);
  // The run's own thread is untouched
  assert.equal(thread.length, 62);
});

test("a short run isn't folded", () => {
  const AC = require("../modules/agent-context");
  const thread = [{ role: "system", content: "S" }, { role: "user", content: "U" },
    { role: "assistant", content: null, tool_calls: [{ id: "a", function: { name: "list_documents", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "a", content: "x".repeat(9000) }];
  const out = AC.fit(thread, 8000);
  assert.equal(out.folded, 0);
});
