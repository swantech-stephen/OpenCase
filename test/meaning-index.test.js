// Search by meaning (#450): passages, what needs a vector, and ranking by meaning
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/meaning-index");
const DB = require("../modules/doc-browser");

const caseWith = (pages) => ({ documents: [{ uid: "d1", id: "Exhibit 1", tags: ["evidence"], pages: pages.map(t => ({ rawText: t })) }] });

test("a long page is cut into overlapping passages broken at sentences; blank pages are skipped", () => {
  const page = "The roof leaked on March 3 and water came through the ceiling. ".repeat(60);
  const parts = M.cut(page);
  assert.ok(parts.length >= 3);
  parts.forEach(p => assert.ok(p.length <= M.PASSAGE_CHARS + 1));
  assert.ok(parts.slice(0, -1).every(p => /\.$/.test(p)), "each full passage ends at a sentence");
  assert.deepEqual(M.cut("   "), []);
  assert.deepEqual(M.cut("Page 2"), []);
});

test("passages carry the document browser's citation and the page viewer's place", () => {
  const c = caseWith(["Invoice 1042 was paid in full on April 2, 2025, by check number 5511.", "", "The landlord never answered the repair request sent on May 1."]);
  const list = M.passages(c);
  assert.equal(DB.documents(c)[0].index, 0);
  assert.deepEqual(list.map(p => [p.label, p.kind, p.index, p.page]), [["Exhibit 1, Pg 1", "exhibit", 0, 1], ["Exhibit 1, Pg 3", "exhibit", 0, 3]]);
});

test("only new or changed text needs a vector; text that's gone is dropped; another model starts over", () => {
  const c = caseWith(["Invoice 1042 was paid in full on April 2, 2025, by check number 5511.", "The landlord never answered the repair request sent on May 1."]);
  const list = M.passages(c);
  let index = M.forModel(null, "embed-a");
  let p = M.plan(list, index);
  assert.equal(p.todo.length, 2);
  M.apply(index, p.todo.map((x, i) => ({ hash: x.hash, vector: [i, 1, 0] })), p.drop);
  assert.equal(M.plan(list, index).todo.length, 0);

  // Page 2 is edited, a page is added before it: page 1's text keeps its vector wherever it moved
  const c2 = caseWith(["A new cover letter about the inspection that was done in June.", "Invoice 1042 was paid in full on April 2, 2025, by check number 5511.", "The landlord answered the repair request on May 9."]);
  p = M.plan(M.passages(c2), index);
  assert.equal(p.todo.length, 2);
  assert.equal(p.drop.length, 1);
  assert.deepEqual(M.status(index, M.passages(c2)), { indexed: 1, total: 3, missing: 2, model: "embed-a" });

  assert.equal(Object.keys(M.forModel(index, "embed-b").vectors).length, 0);
  // A vector of another size is never mixed in
  M.apply(index, [{ hash: "x", vector: [1, 2] }]);
  assert.equal(index.vectors.x, undefined);
});

test("search ranks pages by meaning, one hit per page, with the closest line", () => {
  const c = caseWith([
    "Invoice 1042 was paid in full. The check cleared on April 2.",
    "The landlord ignored the repair request. Water kept coming through the ceiling.",
    "Photos of the kitchen taken in June."
  ]);
  const list = M.passages(c);
  const index = M.forModel(null, "m");
  const vec = { 0: [1, 0, 0], 1: [0, 1, 0], 2: [0, 0, 1] };
  M.apply(index, list.map((p, i) => ({ hash: p.hash, vector: vec[i] })));
  const hits = M.search(index, list, [0.1, 0.9, 0.2], { query: "was there water coming through the ceiling" });
  assert.equal(hits[0].page, "Exhibit 1, Pg 2");
  assert.equal(hits[0].line, "Water kept coming through the ceiling.");
  assert.ok(hits.every(h => h.score >= 0.2));
  assert.deepEqual(M.search(index, list, [0.1, 0.9, 0.2], { ref: "Exhibit 9" }), []);
  assert.deepEqual(M.search(index, list, null), []);
});

test("browse offers search_meaning only when given, and awaits it", async () => {
  const c = caseWith(["The landlord ignored the repair request."]);
  const asked = [];
  const replies = [
    { tool_calls: [{ id: "1", function: { name: "search_meaning", arguments: JSON.stringify({ query: "ignored repairs" }) } }] },
    { tool_calls: [{ id: "2", function: { name: "give", arguments: JSON.stringify({ text: "done" }) } }] }
  ];
  let offered = [];
  const out = await DB.browse({
    caseData: c, system: "s", user: "u",
    answer: { name: "give", description: "d", schema: { properties: { text: { type: "string" } } } },
    meaning: async (q) => { asked.push(q); return { hits: [{ page: "Exhibit 1, Pg 1", line: "x" }] }; },
    call: async (messages, tools) => { offered = tools.map(t => t.function.name); return replies.shift(); }
  });
  assert.deepEqual(asked, ["ignored repairs"]);
  assert.ok(offered.includes("search_meaning"));
  assert.equal(out.answer.text, "done");

  let without = [];
  await DB.browse({ caseData: c, system: "s", user: "u", answer: { name: "give", description: "d", schema: { properties: { text: { type: "string" } } } },
    call: async (m, tools) => { without = tools.map(t => t.function.name); return { tool_calls: [{ id: "1", function: { name: "give", arguments: "{}" } }] }; } });
  assert.ok(!without.includes("search_meaning"));
});
