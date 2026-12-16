const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/default-judgment");
const T = require("../modules/doc-templates");
const ProSe = require("../modules/pro-se-guide");

const base = (jurisdiction = "GA") => ({
  partyRole: "PLAINTIFF",
  caseInfo: { jurisdiction, plaintiff: "Ann Lee", defendant: "Bob Ray" },
  documents: [],
  service: [
    { id: "s1", kind: "complaint", direction: "by-us", party: "Bob Ray", method: "personal", on: "2025-03-10", proof: "u1" },
    { id: "s2", kind: "complaint", direction: "by-us", party: "Bob Ray", method: "mail", on: "2025-03-20" }
  ],
  damages: { lines: [{ id: "l1", category: "Property damage", description: "Fence repair", amount: 250000, date: "2025-02-01", cite: "Exhibit 3" }], interest: { rate: 0 } }
});

test("the answer deadline counts from the earliest service, and a late answer is flagged", () => {
  const s = D.status(base(), { today: "2025-05-01" });
  assert.ok(s.applies);
  assert.strictEqual(s.served.length, 1);
  assert.strictEqual(s.due, "2025-04-09");
  assert.ok(s.missed && !s.closed);
  assert.strictEqual(s.openUntil, "2025-04-24");
  assert.strictEqual(s.steps.find(x => x.id === "entry").title, "Default (automatic here)");
  assert.strictEqual(D.status(base(), { today: "2025-04-05" }).missed, false);
});

test("federal cases ask the clerk to enter default, then move for judgment", () => {
  const s = D.status(base("US"), { today: "2025-05-01" });
  assert.strictEqual(s.due, "2025-03-31");
  const entry = s.steps.find(x => x.id === "entry");
  assert.strictEqual(entry.cite, "Fed. R. Civ. P. 55(a)");
  assert.strictEqual(entry.template, "request-for-entry-of-default");
  assert.strictEqual(s.steps.find(x => x.id === "military").cite, "50 U.S.C. § 3931");
});

test("doesn't apply for a defendant or with no recorded service; closes once the answer is in", () => {
  assert.strictEqual(D.status({ ...base(), partyRole: "DEFENDANT" }).applies, false);
  assert.strictEqual(D.status({ ...base(), service: [] }).applies, false);
  const c = base();
  c.caseInfo.answerReceived = true;
  const s = D.status(c, { today: "2025-05-01" });
  assert.ok(s.closed && !s.missed);
  assert.ok(s.steps.filter(x => x.id !== "wait").every(x => x.notNeeded));
  const d = base();
  d.docketWatch = { entries: [{ key: "k", date: "2025-04-20", text: "ANSWER to Complaint by Bob Ray" }] };
  assert.ok(D.status(d, { today: "2025-05-01" }).closed);
});

test("next steps point to the default path only when the deadline passed", () => {
  const steps = ProSe.nextSteps(base("US"), { now: new Date("2025-05-01T12:00:00Z"), limit: 0 });
  const step = steps.find(s => s.id === "default");
  assert.ok(step);
  assert.match(step.title, /^They didn't answer by .*: ask the clerk to enter default$/);
  assert.strictEqual(step.action.fn, "openDefaultJudgment");
  const c = base("US"); D.mark(c, "entered", "2025-04-05");
  assert.match(ProSe.nextSteps(c, { now: new Date("2025-05-01T12:00:00Z"), limit: 0 }).find(s => s.id === "default").title, /affidavit about military service/);
});

test("the drafts fill in the service, the missed deadline and the damages", () => {
  const ctx = { activeRole: "Plaintiff", activeParty: "Ann Lee", opposingRole: "Defendant", opposingParty: "Bob Ray", plaintiff: "Ann Lee", defendant: "Bob Ray", info: {}, jurisdiction: { id: "US" } };
  const chrome = { courtHeader: () => "", caption: () => "", titleBlock: t => `<h1>${t}</h1>`, signatureBlock: () => "", certificateOfService: () => "" };
  const data = D.draftData(base("US"), { today: "2025-05-01", labelOf: () => "Exhibit 7" });
  const req = T.render(T.get("request-for-entry-of-default"), ctx, { defaultJudgment: data }, chrome);
  assert.match(req, /under Fed\. R\. Civ\. P\. 55\(a\)/);
  assert.match(req, /Bob Ray was served with the Summons and Complaint on Mar 10, 2025, as shown by the return of service \(Exhibit 7\)/);
  assert.match(req, /The time to answer expired on Mar 31, 2025/);
  const mot = T.render(T.get("motion-for-default-judgment"), ctx, { defaultJudgment: data }, chrome);
  assert.match(mot, /Property damage: Fence repair, \$2,500\.00 \(Exhibit 3\)/);
  assert.match(mot, /in the amount of \$2,500\.00/);
  assert.match(mot, /\[date default was entered\]/);
});
