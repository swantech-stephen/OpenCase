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

test("other states: the jurisdiction picks the notice-of-claim rule (#869)", () => {
  const names = s => P.suggestions(s).map(x => x.rule);
  assert.deepStrictEqual(names({ caseInfo: { jurisdiction: "NY", defendant: "City of Albany; State of New York" } }), ["ny-local", "ny-state"]);
  assert.deepStrictEqual(names({ caseInfo: { jurisdiction: "CA", defendant: "County of Alameda and Oakland Unified School District" } }), ["ca-public"]);
  assert.deepStrictEqual(names({ caseInfo: { jurisdiction: "VA", defendant: "Commonwealth of Virginia, Fairfax County" } }), ["va-local", "va-state"]);
  assert.deepStrictEqual(names({ caseInfo: { jurisdiction: "OH", defendant: "City of Dayton and the U.S. Postal Service" } }), ["ftca"]);
  // Georgia (and no jurisdiction set) keeps the Georgia rules; a school district has none here
  assert.deepStrictEqual(names({ caseInfo: { defendant: "Example School District" } }), []);
});

test("day-based notice, waiting months and the last day to sue", () => {
  const c = { presuit: [] };
  const ny = P.add(c, { rule: "ny-local", incidentOn: "2026-01-10", sentOn: "2026-02-01" }).notice;
  assert.deepStrictEqual(P.dates(ny), { noticeBy: "2026-04-10", suitFrom: "2026-03-03", suitBy: "2027-04-10" });
  const nj = P.add(c, { rule: "nj-public", incidentOn: "2026-03-01", receivedOn: "2026-04-15" }).notice;
  assert.deepStrictEqual(P.dates(nj), { noticeBy: "2026-05-30", suitFrom: "2026-10-15", suitBy: "2028-03-01" });
  const ca = P.add(c, { rule: "ca-public", incidentOn: "2026-01-05", sentOn: "2026-03-01", deniedOn: "2026-03-20" }).notice;
  assert.deepStrictEqual(P.dates(ca), { noticeBy: "2026-07-05", suitFrom: "2026-03-20", suitBy: "2026-09-20" });
  const e = P.deadlineEntries({ presuit: [{ id: "PN9", rule: "co-public", incidentOn: "2026-06-01" }] }, { today: "2026-06-02" });
  assert.match(e[0].rule, /^182 days from the incident/);
  assert.strictEqual(P.period(P.RULES["fl-gov"]), "3 years");
  assert.match(P.NOTE, /not legal advice/);
});

test("every rule is complete", () => {
  for (const [id, r] of Object.entries(P.RULES)) for (const k of ["label", "cite", "content", "howToSend", "law"]) assert.ok(r[k], `${id}.${k}`);
  for (const m of Object.values(P.BY_STATE)) for (const rule of Object.values(m)) assert.ok(P.RULES[rule], rule);
});
