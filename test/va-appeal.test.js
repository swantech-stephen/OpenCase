const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/va-appeal");
const DeadlineRules = require("../modules/deadline-rules");

test("record, issues, evidence and validation", () => {
  const c = {};
  assert.ok(V.set(c, { decisionOn: "2/1/2026" }).error);
  assert.ok(V.set(c, { decisionBy: "court" }).error);
  assert.ok(V.set(c, { lane: "appeal" }).error);
  V.set(c, { veteran: "Pat Lee", decisionOn: "2026-02-01", decisionBy: "rating", lane: "supplemental" });
  assert.ok(V.addIssue(c, {}).error);
  assert.ok(V.addIssue(c, { issue: "Tinnitus", result: "maybe" }).error);
  const { issue } = V.addIssue(c, { issue: "Tinnitus" });
  assert.strictEqual(issue.result, "denied");
  V.updateIssue(c, issue.id, { addEvidence: "Medical opinion (nexus letter) linking the condition to service" });
  V.updateIssue(c, issue.id, { addEvidence: "My own statement" });
  V.updateIssue(c, issue.id, { addEvidence: "My own statement" });
  assert.strictEqual(V.read(c).issues[0].evidence.length, 2);
  V.updateIssue(c, issue.id, { removeEvidence: "My own statement" });
  assert.deepStrictEqual(V.read(c).issues[0].evidence, ["Medical opinion (nexus letter) linking the condition to service"]);
  assert.ok(V.updateIssue(c, "nope", {}).error);
  assert.ok(V.updateIssue(c, issue.id, { result: "x" }).error);
  assert.ok(V.removeIssue(c, "nope").error);
  V.removeIssue(c, issue.id);
  assert.strictEqual(V.read(c).issues.length, 0);
});

test("lanes open, dates and warnings", () => {
  assert.deepStrictEqual(V.lanesOpen({ vaAppeal: { decisionBy: "hlr" } }), ["supplemental", "board-direct", "board-evidence", "board-hearing"]);
  assert.deepStrictEqual(V.lanesOpen({ vaAppeal: { decisionBy: "board" } }), ["supplemental", "hlr"]);
  assert.deepStrictEqual(V.dates({ vaAppeal: { decisionOn: "2026-02-28" } }), { keepEffectiveBy: "2027-02-28", cavcBy: "" });
  assert.deepStrictEqual(V.dates({ vaAppeal: { decisionOn: "2026-02-28", contested: true } }).keepEffectiveBy, "2026-04-29");
  assert.strictEqual(V.dates({ vaAppeal: { decisionOn: "2026-02-28", decisionBy: "board" } }).cavcBy, "2026-06-28");
  const c = { vaAppeal: { decisionOn: "2026-02-01", decisionBy: "hlr", lane: "hlr", issues: [{ id: "a", issue: "Back", result: "denied", evidence: ["My own statement"] }] } };
  const w = V.warnings(c, { today: "2027-01-15" }).join("\n");
  assert.match(w, /File a review by 2027-02-01 \(one year from the decision\) to keep the original effective date: 17 days left/);
  assert.match(w, /can't get another Higher-Level Review/);
  assert.match(w, /Higher-Level Review isn't available after a higher-level review decision/);
  assert.match(w, /new evidence isn't considered/);
  assert.match(w, /at least as likely as not/);
  assert.match(w, /Information, not legal advice\./);
  assert.match(V.warnings(c, { today: "2027-03-01" }).join("\n"), /ended 2027-02-01/);
  assert.match(V.warnings({ vaAppeal: { decisionOn: "2026-02-28", decisionBy: "board" } }, { today: "2026-03-01" }).join("\n"), /Court of Appeals for Veterans Claims, file a Notice of Appeal with the Court by 2026-06-28/);
  assert.match(V.warnings({ vaAppeal: { lane: "supplemental", issues: [{ issue: "Knee" }] } }).join("\n"), /needs new and relevant evidence/);
});

test("drafts and deadlines", () => {
  const c = { vaAppeal: { veteran: "Pat <Lee>", fileNumber: "1234", decisionOn: "2026-02-01", decisionBy: "rating", lane: "board-evidence", issues: [{ id: "a", issue: "PTSD", result: "low", rating: "30%", wanted: "70%", evidence: ["Private medical records"] }] } };
  const s = V.statementHtml(c, { today: "2026-03-01" });
  assert.match(s, /Pat &lt;Lee&gt;/);
  assert.match(s, /PTSD: Rating too low, rated 30%; I ask for 70%\. Evidence: Private medical records\./);
  assert.match(s, /Board appeal: Evidence Submission/);
  assert.match(V.coverHtml(c), /Board of Veterans' Appeals[\s\S]*VA Form 10182/);
  assert.match(V.cfileHtml(c), /Privacy Act/);
  assert.ok(DeadlineRules.list(c, { now: "2026-03-01" }).some(d => d.id === "va-effective" && d.due === "2027-02-01"));
  c.vaAppeal.filedOn = "2026-03-05";
  assert.deepStrictEqual(V.deadlineEntries(c, { today: "2026-03-01" }), []);
  c.vaAppeal.decisionBy = "board";
  assert.deepStrictEqual(V.deadlineEntries(c, { today: "2026-03-01" }).map(d => [d.id, d.due]), [["va-cavc", "2026-06-01"]]);
});
