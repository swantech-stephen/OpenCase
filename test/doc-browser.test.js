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

function bigCase(pageCount, text = n => `Page ${n} text.`) {
  return { documents: [{ id: "Exhibit 1", tags: ["exhibit"], fileName: "texts.pdf", pages: Array.from({ length: pageCount }, (_, i) => ({ rawText: text(i + 1) })) }] };
}

test("find takes a ref, an exhibit number, a file name, or a citation with its page, and lists the documents when it can't", () => {
  const c = caseWithDocs();
  assert.equal(DB.find(c, "exhibit 1").ref, "Exhibit 1");
  assert.equal(DB.find(c, "1").ref, "Exhibit 1");
  assert.equal(DB.find(c, "Exhibit 1, Pg 3").ref, "Exhibit 1");
  assert.equal(DB.find(c, "ACME-RESPONSES.PDF").kind, "discovery");
  assert.equal(DB.find(c, "acme-resp").kind, "discovery", "part of the file name");
  assert.equal(DB.find(c, ""), null);
  assert.match(DB.outline(c, "Exhibit 9").error, /No document "Exhibit 9"\. Documents: .*Exhibit 1/);
});

test("pages can be asked for as a list, a range string or from/to; pages that don't exist are skipped", () => {
  const c = bigCase(10);
  const labels = args => DB.read(c, "Exhibit 1", args).read.map(p => p.label.replace("Exhibit 1, Pg ", ""));
  assert.deepEqual(labels({ pages: "3-5, 8" }), ["3", "4", "5", "8"]);
  assert.deepEqual(labels({ pages: [2, 2, 99] }), ["2"]);
  assert.deepEqual(labels({ from: 9, to: 20 }), ["9", "10"]);
  assert.deepEqual(labels({}), ["1"]);
  const none = DB.read(c, "Exhibit 1", { pages: [50] });
  assert.match(none.error, /No such page\. Exhibit 1 has 10 pages\./);
});

test("reading stops before the text gets too long and says which page to read next", () => {
  const c = bigCase(5, () => "x".repeat(5000));
  const r = DB.read(c, "Exhibit 1", { pages: "1-5" });
  assert.equal(r.read.length, 2);
  assert.ok(r.text.length <= DB.MAX_READ_CHARS);
  assert.equal(r.more, "Stopped after 2 pages to keep this short. Read page 3 next.");
  const huge = DB.read(bigCase(1, () => "y".repeat(30000)), "Exhibit 1", { pages: [1] });
  assert.ok(huge.text.length <= DB.MAX_READ_CHARS + 2, "one huge page is clipped, not skipped");
  assert.match(DB.read(bigCase(1, () => ""), "Exhibit 1", { pages: [1] }).text, /a scan not read yet/);
});

test("a long document is outlined 40 pages at a time", () => {
  const out = DB.outline(bigCase(55), "Exhibit 1");
  assert.equal(out.pages.length, 40);
  assert.match(out.more, /Outline again from page 41/);
  const rest = DB.outline(bigCase(55), "Exhibit 1", { from: 41 });
  assert.deepEqual([rest.pages[0].page, rest.pages.at(-1).page, rest.more], [41, 55, undefined]);
});

test("search matches all the words on a line in any order, caps the hits, and can stay in one document", () => {
  const c = bigCase(40, n => `Line about the lease renewal ${n}\nother words`);
  const all = DB.search(c, "renewal lease");
  assert.equal(all.total, 40);
  assert.equal(all.hits.length, 30);
  assert.match(all.more, /10 more lines match/);
  assert.equal(DB.search(c, "\"lease renewal 7\"").hits[0].page, "Exhibit 1, Pg 7");
  assert.match(DB.search(c, "  ").error, /Give the words/);
  assert.match(DB.search(c, "lease", { ref: "Exhibit 5" }).error, /No document/);
  assert.equal(DB.search(caseWithDocs(), "admitted", { ref: "Exhibit 1" }).total, 0);
});

test("the tools record every page read, and an unknown tool is an error the model can read", () => {
  const seen = new Map();
  const r = DB.runTool(caseWithDocs(), "read_pages", { document: "Responses", pages: [2] }, seen);
  assert.ok(!("read" in r), "the page list stays out of what the model sees");
  assert.deepEqual([...seen.keys()], ["Responses, Pg 2"]);
  assert.match(DB.runTool(caseWithDocs(), "delete_everything", {}, seen).error, /Unknown tool/);
  assert.ok(DB.runTool(caseWithDocs(), "list_documents", { kind: "exhibit" }).documents.every(d => d.kind === "exhibit"));
});

test("a number in a search matches that number only", () => {
  const c = bigCase(1, () => "REQUEST NO. 4: Admit A.\nREQUEST NO. 40: Admit B.\nREQUEST NO. 14: Admit C.");
  assert.deepEqual(DB.search(c, "REQUEST NO. 4").hits.map(h => h.line), ["REQUEST NO. 4: Admit A."]);
  assert.deepEqual(DB.search(c, "no. 40 request").hits.map(h => h.line), ["REQUEST NO. 40: Admit B."]);
  assert.equal(DB.search(c, "admit").total, 3);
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

test("pages and documents named the loose ways a small model writes them still read the right pages", () => {
  const c = caseWithDocs();
  const ref = DB.list(c).find(d => d.kind === "discovery").ref;
  const pagesRead = (pages) => DB.read(c, ref, { pages }).read.map(p => p.label.replace(/^.*Pg /, ""));
  assert.deepEqual(pagesRead("Pg 3"), ["3"]);
  assert.deepEqual(pagesRead("pages 2 and 3"), ["2", "3"]);
  assert.deepEqual(pagesRead("1 through 2"), ["1", "2"]);
  assert.deepEqual(pagesRead(`${ref}, Pg 2`), ["2"]);
  assert.deepEqual(pagesRead(["2", 3]), ["2", "3"]);
  assert.deepEqual(pagesRead("9"), [], "a page that doesn't exist reads nothing, never page 1");
  for (const name of ["Ex. 1", "Exhibit #1", "exh 1", "Exhibit No. 1", "EXHIBIT 1, page 1"]) assert.equal(DB.find(c, name)?.ref, "Exhibit 1", name);
});

test("a reply with two JSON objects, or prose after one, gives the first object", () => {
  assert.deepEqual(DB.jsonIn('{"tool": "read_pages", "args": {"pages": "2"}}\n{"tool": "answer", "args": {}}'), { tool: "read_pages", args: { pages: "2" } });
  assert.deepEqual(DB.jsonIn('Sure. {"tool": "outline", "args": {"ref": "a {b}"}} Then I will {read} it.'), { tool: "outline", args: { ref: "a {b}" } });
  assert.equal(DB.jsonIn("no json here"), null);
});

test("list_documents sends a long list fifty at a time and narrows by words", () => {
  const data = { caseInfo: {}, exhibits: Array.from({ length: 130 }, (_, i) => ({ id: `Exhibit ${i + 1}`, userDesc: i === 76 ? "Roof estimate from the contractor" : "A letter", pages: [{ rawText: `Page one of exhibit ${i + 1}.` }] })) };
  const first = DB.runTool(data, "list_documents", {});
  assert.equal(first.total, 130);
  assert.equal(first.documents.length, 50);
  assert.match(first.more, /^80 more documents: call list_documents again with from: 51/);
  const last = DB.runTool(data, "list_documents", { from: 101 });
  assert.equal(last.documents.length, 30);
  assert.equal(last.more, undefined);
  const q = DB.runTool(data, "list_documents", { query: "roof ESTIMATE" });
  assert.equal(q.matched, 1);
  assert.equal(q.documents[0].ref, "Exhibit 77");
  // A short list is as it was: every document, no paging notes
  const few = DB.runTool({ caseInfo: {}, exhibits: data.exhibits.slice(0, 4) }, "list_documents", {});
  assert.deepEqual(Object.keys(few), ["total", "documents"]);
  assert.equal(few.documents.length, 4);
});
