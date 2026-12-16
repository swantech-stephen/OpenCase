const test = require("node:test");
const assert = require("node:assert");
const DA = require("../modules/deemed-admissions");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { jurisdiction: "US" },
  timeline: [
    { servedBy: "PLAINTIFF", event: "Our own fact.", status: "Admitted" },
    { servedBy: "DEFENDANT", event: "Admit that you never paid rent. #[Exhibit 2, Pg 1]", status: "Pending", servedOn: "2026-10-01" },
    { servedBy: "DEFENDANT", event: "Admit that the lease ended in May.", status: "Pending", servedOn: "2026-10-01" },
    { servedBy: "DEFENDANT", event: "Admit you received the notice.", status: "Denied", servedOn: "2026-10-01" }
  ]
});

test("finds their unanswered requests for admission once the day has passed", () => {
  const c = base();
  assert.strictEqual(DA.overdue(c, { now: "2026-10-15" }).length, 0);
  const items = DA.overdue(c, { now: "2026-12-01" });
  assert.deepStrictEqual(items.map(i => i.index), [1, 2]);
  assert.strictEqual(items[0].text, "Admit that you never paid rent.");
});

test("missing lists what the motion still needs; the motion has both prongs and Exhibit A", () => {
  const c = base();
  const items = DA.overdue(c, { now: "2026-12-01" });
  assert.strictEqual(DA.missing(c, items).length, 4);
  DA.save(c, { answers: { 1: "Denied. I paid rent each month; see Exhibit 3.", 2: "Admitted." }, reason: "I was in the hospital in November.", merits: "Request 1 is untrue: the bank statements show every payment.", prejudice: "Discovery is open until March and no trial date is set." });
  assert.deepStrictEqual(DA.missing(c, items), []);
  const html = DA.motionHtml(c, items, { we: "Ann Doe" });
  assert.match(html, /Fed\. R\. Civ\. P\. 36\(b\)/);
  assert.match(html, /promote the presentation of the merits/);
  assert.match(html, /will not be prejudiced/);
  assert.match(html, /EXHIBIT A/);
  assert.match(html, /I paid rent each month/);
  assert.match(html, /hospital in November/);
  assert.strictEqual(DA.rule({ caseInfo: { jurisdiction: "GA" } }).withdraw, "O.C.G.A. § 9-11-36(b)");
  DA.save(c, { answers: { 2: "" } });
  assert.strictEqual(c.deemedRelief.answers[2], undefined);
});
