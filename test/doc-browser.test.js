// Run with: npm test
// DocBrowser: listing the case's documents by title, outlining one, reading pages, searching, and the browse loop.
const test = require("node:test");
const assert = require("node:assert/strict");
const DB = require("../modules/doc-browser");

function caseWithDocs() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC" },
    timeline: [{ event: "Admit that the roof leaked in April.", servedBy: "PLAINTIFF", status: "Pending", response: "" }],
    interrogatories: [], documentRequests: [],
    documents: [
      { id: "Exhibit 1", tags: ["exhibit"], fileName: "cat.jpg", pages: [{ rawText: "A photo of a cat." }] },
      { id: "Responses", tags: ["discovery"], fileName: "acme-responses.pdf", pages: [
        { rawText: "IN THE STATE COURT OF FULTON COUNTY\nJANE ROE,\nPlaintiff,\nv.\nDEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nComes now Defendant." },
        { rawText: "REQUEST FOR ADMISSION NO. 1: Admit that you received Invoice #1042.\nRESPONSE: Admitted." },
        { rawText: "REQUEST FOR ADMISSION NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the objection, denied." }
      ] }
    ]
  };
}

test("list shows each document like ls: ref, title from its first page, who it is from, page count", () => {
  const docs = DB.list(caseWithDocs());
  const resp = docs.find(d => d.kind === "discovery");
  assert.equal(resp.title, "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION");
  assert.equal(resp.pages, 3);
  assert.equal(resp.file, "acme-responses.pdf");
  assert.match(resp.from, /Defendant.s responses/);
  assert.ok(docs.some(d => d.kind === "exhibit"));
  assert.deepEqual(DB.list(caseWithDocs(), { kind: "exhibit" }).map(d => d.kind), ["exhibit"]);
});

test("outline lists each page's headings and numbered items; read heads each page with its citation label", () => {
  const c = caseWithDocs();
  const ref = DB.list(c).find(d => d.kind === "discovery").ref;
  const o = DB.outline(c, ref);
  assert.equal(o.pageCount, 3);
  assert.ok(o.pages[2].headings.some(h => /^REQUEST FOR ADMISSION NO\. 2/.test(h)));
  const r = DB.read(c, ref, { pages: [3] });
  assert.match(r.text, new RegExp(`=== ${ref}, Pg 3 ===`));
  assert.match(r.text, /Subject to the objection, denied\./);
  assert.deepEqual(r.read.map(p => p.label), [`${ref}, Pg 3`]);
  assert.match(DB.outline(c, "nope").error, /No document "nope"/);
  assert.equal(DB.find(c, "acme-responses.pdf").ref, ref);
  assert.equal(DB.find(c, `${ref}, Pg 2`).ref, ref);
});

test("search finds the lines with the words, and the page each is on", () => {
  const c = caseWithDocs();
  const s = DB.search(c, "roof leaked");
  assert.equal(s.total, 1);
  assert.match(s.hits[0].page, /, Pg 3$/);
  assert.equal(DB.search(c, "cat", { ref: "Exhibit 1" }).hits[0].page, "Exhibit 1, Pg 1");
});

test("browse runs list → outline → read → answer, and keeps the pages read", async () => {
  const c = caseWithDocs();
  const ref = DB.list(c).find(d => d.kind === "discovery").ref;
  const script = [
    { tool_calls: [{ id: "1", function: { name: "list_documents", arguments: "{}" } }] },
    { tool_calls: [{ id: "2", function: { name: "outline_document", arguments: JSON.stringify({ document: ref }) } }] },
    { tool_calls: [{ id: "3", function: { name: "read_pages", arguments: JSON.stringify({ document: ref, pages: [3] }) } }] },
    { tool_calls: [{ id: "4", function: { name: "answer", arguments: JSON.stringify({ found: true, response: "Denied." }) } }] }
  ];
  const seenTools = [];
  const steps = [];
  const out = await DB.browse({
    caseData: c,
    call: async (messages, tools) => { seenTools.push(tools.map(t => t.function.name)); return script.shift(); },
    system: "Find it.", user: "Admit that the roof leaked in April.",
    answer: { name: "answer", description: "The result.", schema: { type: "object", properties: { found: { type: "boolean" }, response: { type: "string" } } } },
    onStep: text => steps.push(text)
  });
  assert.deepEqual(out.answer, { found: true, response: "Denied." });
  assert.deepEqual(out.read.map(p => p.label), [`${ref}, Pg 3`]);
  assert.equal(out.steps, 3);
  assert.deepEqual(seenTools[0], ["list_documents", "outline_document", "read_pages", "find_in_documents", "answer"]);
  assert.match(steps[2], /^reading .*Pg 3$/);
});

test("browse takes a JSON text reply as the answer, and makes the model answer after too many steps", async () => {
  const c = caseWithDocs();
  const text = await DB.browse({ caseData: c, call: async () => ({ content: "```json\n{\"found\": false}\n```" }), system: "", user: "", answer: { name: "answer", description: "", schema: { type: "object", properties: { found: { type: "boolean" } } } } });
  assert.deepEqual(text.answer, { found: false });
  let calls = 0;
  const lastTools = [];
  const out = await DB.browse({
    caseData: c, maxSteps: 2, system: "", user: "",
    answer: { name: "answer", description: "", schema: { type: "object", properties: { found: { type: "boolean" } } } },
    call: async (messages, tools) => {
      calls++; lastTools.push(tools.length);
      return tools.length === 1 ? { tool_calls: [{ id: "a", function: { name: "answer", arguments: "{\"found\":false}" } }] } : { tool_calls: [{ id: `x${calls}`, function: { name: "list_documents", arguments: "{}" } }] };
    }
  });
  assert.deepEqual(out.answer, { found: false });
  assert.deepEqual(lastTools, [5, 5, 1]);
});

test("browse works without native tools: the model replies {tool, args} as JSON text", async () => {
  const c = caseWithDocs();
  const ref = DB.list(c).find(d => d.kind === "discovery").ref;
  const replies = [
    `{"tool": "find_in_documents", "args": {"query": "roof leaked"}}`,
    JSON.stringify({ tool: "read_pages", args: { document: ref, pages: [3] } }),
    `Here you go: {"tool": "answer", "args": {"found": true, "response": "Denied."}}`
  ];
  const sent = [];
  const out = await DB.browse({
    caseData: c, nativeTools: false, system: "S", user: "U",
    answer: { name: "answer", description: "", schema: { type: "object", properties: { found: { type: "boolean" }, response: { type: "string" } } } },
    call: async (messages, tools) => { sent.push({ tools, last: messages[messages.length - 1] }); return { content: replies.shift() }; }
  });
  assert.deepEqual(out.answer, { found: true, response: "Denied." });
  assert.deepEqual(out.read.map(p => p.label), [`${ref}, Pg 3`]);
  assert.equal(sent[0].tools, undefined);
  assert.equal(sent[1].last.role, "user");
  assert.match(sent[1].last.content, /^Result of find_in_documents:/);
});

test("a search in the model's own words, not the page's, offers the closest pages", () => {
  const r = DB.search(caseWithDocs(), "did they admit receiving the invoices");
  assert.equal(r.total, 0);
  assert.ok(r.closest.length >= 1);
  assert.equal(r.closest[0].page, "Responses, Pg 2");
  assert.match(r.closest[0].line, /Invoice #1042/);
  assert.match(r.note, /exact words/);
});

test("an exact match gives no closest-pages list, and words on no page give none either", () => {
  assert.equal(DB.search(caseWithDocs(), "Invoice #1042").closest, undefined);
  assert.equal(DB.search(caseWithDocs(), "zebra helicopter").closest, undefined);
});
