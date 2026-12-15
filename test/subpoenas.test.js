const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/subpoenas");

test("a subpoena needs a recipient, and documents to list unless it's for testimony", () => {
  const c = {};
  assert.match(S.add(c, { items: "x" }).error, /who the subpoena is for/);
  assert.match(S.add(c, { recipient: "Bank" }).error, /List the documents/);
  const { subpoena } = S.add(c, { recipient: " First Bank ", kind: "documents", items: "1. Statements for account ending 1234\n- Signature cards\n\n", dueOn: "2026-04-01T00:00" });
  assert.deepEqual({ id: subpoena.id, items: subpoena.items, dueOn: subpoena.dueOn, recipient: subpoena.recipient }, { id: "SP1", items: ["Statements for account ending 1234", "Signature cards"], dueOn: "2026-04-01", recipient: "First Bank" });
  assert.equal(S.add(c, { recipient: "Jane Doe", kind: "testimony" }).subpoena.id, "SP2");
  assert.equal(S.edit(c, "sp1", { place: "Courthouse" }).subpoena.place, "Courthouse");
  assert.equal(S.tagOf(subpoena), "Subpoena SP1");
});

test("status follows service, the due date, objections, production and closing", () => {
  const c = { service: [{ id: "S1", on: "2026-03-01" }] };
  const { subpoena: s } = S.add(c, { recipient: "Bank", items: "Statements", dueOn: "2026-04-01" });
  assert.equal(S.status(c, s, "2026-03-15").state, "draft");
  s.serviceId = "S1";
  assert.equal(S.status(c, s, "2026-03-15").text, "Served 2026-03-01; response due 2026-04-01");
  assert.equal(S.status(c, s, "2026-04-02").state, "overdue");
  assert.deepEqual(S.overdue(c, "2026-04-02").map(x => x.id), ["SP1"]);
  s.objections = "Overbroad";
  assert.equal(S.status(c, s, "2026-04-02").state, "objected");
  s.produced = ["ex-1"];
  assert.equal(S.status(c, s, "2026-04-02").text, "1 record produced");
  s.closed = true;
  assert.equal(S.status(c, s, "2026-04-02").state, "closed");
});

test("the notice to the other parties and the draft are filled from the record", () => {
  const c = { caseInfo: { court: "Superior Court", plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-1" } };
  const { subpoena: s } = S.add(c, { recipient: "First <Bank>", items: "Statements\nCards", dueOn: "2026-04-01", place: "12 Elm St" });
  const n = S.noticeEntry(c, s, { date: "2026-03-01", with: "Defense counsel" });
  assert.equal(n.topic, "Notice of subpoena SP1 to First <Bank>");
  assert.match(n.summary, /to respond by 2026-04-01\. It asks for: Statements; Cards\./);
  const html = S.draftHtml(c, s, { requester: "Ann Lee, pro se" });
  assert.match(html, /Subpoena to produce documents/);
  assert.match(html, /To: <strong>First &lt;Bank&gt;<\/strong>/);
  assert.match(html, /at 12 Elm St on or before April 1, 2026/);
  assert.match(html, /<li>Cards<\/li>/);
  assert.doesNotMatch(html, /to testify in this case/);
  assert.match(html, /use your court's form/);
  assert.match(S.draftHtml(c, { ...s, kind: "both" }), /to testify and produce documents/);
});
