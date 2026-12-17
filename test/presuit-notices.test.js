const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/presuit-notices");

test("suggestions from the defendant and the counts", () => {
  const c = { caseInfo: { jurisdiction: "GA", defendant: "City of Example and Cobb County" }, counts: [{ title: "Medical malpractice", description: "breach of the standard of care" }] };
  assert.deepStrictEqual(P.suggestions(c).map(s => s.rule), ["ga-city", "ga-county", "expert-affidavit"]);
  assert.deepStrictEqual(P.suggestions({ caseInfo: { defendant: "United States Postal Service" } }).map(s => s.rule), ["ftca"]);
  assert.deepStrictEqual(P.suggestions({ caseInfo: { defendant: "Acme Corp" } }), []);
});

test("a city: six months to give notice, then 30 days before suit", () => {
  const c = {};
  const { notice } = P.add(c, { rule: "ga-city", incidentOn: "2026-02-28" });
  assert.strictEqual(P.dates(notice).noticeBy, "2026-08-28");
  let e = P.deadlineEntries(c, { today: "2026-03-01" });
  assert.deepStrictEqual(e.map(x => [x.id, x.due]), [["presuit-PN1", "2026-08-28"]]);
  assert.ok(P.missing(notice, { today: "2026-03-01" }).some(m => /specific amount/.test(m)));
  P.edit(c, "PN1", { sentOn: "2026-04-01", receivedOn: "2026-04-03", method: "certified mail", amount: "$12,500", recipient: "Mayor and Council" });
  e = P.deadlineEntries(c, { today: "2026-04-04" });
  assert.deepStrictEqual(e.map(x => [x.id, x.due]), [["presuit-wait-PN1", "2026-05-03"]]);
  const html = P.noticeHtml(c, "PN1", { claimant: "Pat Doe", today: "2026-04-01" });
  assert.match(html, /36-33-5/);
  assert.match(html, /\$12,500\.00/);
  assert.match(html, /February 28, 2026/);
});

test("the State: denial or 90 days; FTCA: six months after denial", () => {
  const c = {};
  P.add(c, { rule: "ga-state", incidentOn: "2026-01-10", sentOn: "2026-02-01" });
  assert.strictEqual(P.dates(P.find(c, "PN1")).suitFrom, "2026-05-02");
  P.edit(c, "PN1", { deniedOn: "2026-03-01" });
  assert.strictEqual(P.dates(P.find(c, "PN1")).suitFrom, "2026-03-01");
  P.add(c, { rule: "ftca", incidentOn: "2025-06-01", sentOn: "2025-07-01", deniedOn: "2026-01-15" });
  const d = P.dates(P.find(c, "PN2"));
  assert.strictEqual(d.noticeBy, "2027-06-01");
  assert.strictEqual(d.suitBy, "2026-07-15");
  assert.ok(P.add(c, { rule: "nope" }).error);
});
