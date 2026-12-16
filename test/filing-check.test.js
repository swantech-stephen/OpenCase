// "Check against the filings": the no-AI checks, page picking, and that the AI's quotes only count when they are
// really on the page. No network.
const test = require("node:test");
const assert = require("node:assert/strict");
const FC = require("../modules/filing-check");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC" },
  timeline: [
    { date: "", event: "Admit that you recieved Invoice #1042 on Mrch 3.", status: "Denied", response: "Admitted.", servedBy: "PLAINTIFF", number: 1, requestSource: "Discovery 1, Pg 1" },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", response: "", servedBy: "PLAINTIFF", number: 2 },
    { date: "2026-01-02", event: "I called the office.", status: "Pending", response: "" }
  ],
  interrogatories: [
    { text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "Identify every person who inspected the roof.", status: "Answered" },
    { text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "", status: "" }
  ],
  documentRequests: [],
  documents: [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the\nobjection, denied." }
  ] }]
});

test("only items that came from filings are checked: a fact the user typed is left alone", () => {
  assert.deepEqual(FC.items(base()).map(i => `${i.kind}:${i.index}`), ["admissions:0", "admissions:1", "interrogatories:0", "interrogatories:1"]);
});

test("ruleChecks: status the response contradicts, a response that is the request, and a request listed twice", () => {
  const out = FC.ruleChecks(base());
  const by = (kind, index, field) => out.find(f => f.kind === kind && f.index === index && f.field === field);
  assert.deepEqual([by("admissions", 0, "status").current, by("admissions", 0, "status").proposed], ["Denied", "Admitted"]);
  assert.ok(by("interrogatories", 0, "response").question);
  assert.ok(by("interrogatories", 1, "duplicate").question);
  assert.equal(by("admissions", 1, "status"), undefined);
});

test("the AI's quotes become fixes only when they are on the page it names", () => {
  const c = base();
  const pages = FC.pagesFor(c, "admissions", 0);
  assert.equal(pages[0].label, "Defendant's Responses, Pg 1");
  const out = FC.findingsFromReply(c, "admissions", 0, {
    request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" },
    response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" },
    problem: ""
  }, pages);
  assert.deepEqual(out.map(f => [f.field, f.proposed]), [["text", "Admit that you received Invoice #1042 on March 3."]]);

  // A made-up quote is dropped; a response split over lines still counts
  const c2 = base();
  const p2 = FC.pagesFor(c2, "admissions", 1);
  const out2 = FC.findingsFromReply(c2, "admissions", 1, {
    request: { found: true, filed: "Admit that the roof leaked badly in April.", page: "Defendant's Responses, Pg 2" },
    response: { found: true, filed: "RESPONSE: Defendant objects as vague. Subject to the objection, denied.", page: "Defendant's Responses, Pg 2" },
    problem: "None."
  }, p2);
  assert.deepEqual(out2.map(f => [f.field, f.proposed, f.status]), [["response", "Defendant objects as vague. Subject to the objection, denied.", "Denied"]]);

  assert.ok(FC.apply(c2, out2[0]));
  assert.deepEqual([c2.timeline[1].response, c2.timeline[1].status, c2.timeline[1].responseSource], ["Defendant objects as vague. Subject to the objection, denied.", "Denied", "Defendant's Responses, Pg 2"]);
  assert.equal(FC.apply(c2, { question: true, kind: "admissions", index: 1 }), false);
});

test("a problem the AI notices becomes a question, not a change", () => {
  const c = base();
  const out = FC.findingsFromReply(c, "admissions", 1, { request: { found: false, filed: "", page: "" }, response: { found: false, filed: "", page: "" }, problem: "The filing numbers this request 3, not 2." }, FC.pagesFor(c, "admissions", 1));
  assert.deepEqual(out.map(f => [f.field, !!f.question, f.reason]), [["check", true, "The filing numbers this request 3, not 2."]]);
});

test("a response headed 'Response to Request for Admission No. 5' on request No. 2 is flagged as another request's", () => {
  const c = base();
  c.timeline[1].response = "RESPONSE TO REQUEST FOR ADMISSION NO. 5: Denied.";
  c.timeline[0].response = "Response to Request No. 1: Admitted.";
  c.timeline[0].status = "Admitted";
  const out = FC.ruleChecks(c).filter(f => f.kind === "admissions" && f.field === "response");
  assert.deepEqual(out.map(f => f.index), [1]);
  assert.match(out[0].reason, /starts with No\. 5, but this is No\. 2/);
});

test("a quote whose page a small model named loosely is found on the pages it was shown; one on no page is still dropped", () => {
  const c = base();
  const pages = FC.pagesFor(c, "admissions", 0);
  const loose = FC.findingsFromReply(c, "admissions", 0, {
    request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Pg 1" },
    response: { found: false, filed: "", page: "" }, problem: ""
  }, pages);
  assert.deepEqual(loose.map(f => [f.field, f.page]), [["text", "Defendant's Responses, Pg 1"]]);
  const madeUp = FC.findingsFromReply(c, "admissions", 0, {
    request: { found: true, filed: "Admit that you received Invoice #9999 on May 9.", page: "Pg 1" },
    response: { found: false, filed: "", page: "" }, problem: ""
  }, pages);
  assert.deepEqual(madeUp, []);
});

test("a quote counts when the page split one of its words with a hyphen at a line end", () => {
  assert.ok(FC.onPage("Defendant admitted the delivery.", "RESPONSE: Defendant admit-\nted the delivery."));
  assert.ok(FC.onPage("a well-known fact", "a well-known fact"));
  assert.ok(!FC.onPage("Defendant denied the delivery.", "RESPONSE: Defendant admit-\nted the delivery."));
});

test("found written as text: \"false\" is no fix, \"true\" is, and a fenced reply is read", () => {
  const c = base();
  const pages = FC.pagesFor(c, "admissions", 0);
  const reply = found => ({
    request: { found, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" },
    response: { found: false, filed: "", page: "" }, problem: ""
  });
  assert.deepEqual(FC.findingsFromReply(c, "admissions", 0, reply("false"), pages), []);
  assert.equal(FC.findingsFromReply(c, "admissions", 0, reply("true"), pages).length, 1);
  const fenced = "Here it is:\n```json\n" + JSON.stringify(reply(true)) + "\n```";
  assert.equal(FC.findingsFromReply(c, "admissions", 0, fenced, pages).length, 1);
});
