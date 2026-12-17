const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/sur-reply");

const MOTION = `Defendant moves to dismiss the complaint for failure to state a claim. The complaint does not allege facts showing that the contract was breached, because the delivery schedule was never agreed in writing. See Bell Atlantic Corp. v. Twombly, 550 U.S. 544 (2007). The emails attached as Exhibit 1 show only negotiations about the delivery schedule.

Plaintiff's claim for fraud also fails because it is not pleaded with particularity, and the complaint never identifies who said what and when about the delivery schedule. See Exhibit 2.`;
const REPLY = `Plaintiff's response repeats the complaint but does not cure the failure to allege the delivery schedule was agreed in writing, as Twombly requires. 550 U.S. 544.

For the first time, Defendant notes the statute of limitations expired before filing; the limitations period ran in March, two years after the alleged misrepresentation, and the discovery rule cannot toll it here. See Hamburger v. PFM Capital Mgmt., 286 Ga. App. 382 (2007).

The affidavit of the warehouse manager, attached as Exhibit 9, confirms that no shipment left the dock in January, so damages are speculative and unrecoverable.`;

test("finds new exhibits, citations and arguments, not old ones", () => {
  assert.deepEqual(S.exhibitsIn("See Exhibit 7, Ex. B-2 and Exh. 3"), ["7", "B-2", "3"]);
  assert.deepEqual(S.citesIn("Twombly, 550 U.S. 544; 286 Ga. App. 382").map(c => c.key), ["550 U.S. 544", "286 Ga.App. 382"]);
  const pts = S.detectNew(MOTION, REPLY);
  assert.ok(pts.some(p => p.kind === "exhibit" && /^Exhibit 9: The affidavit of the warehouse manager/.test(p.text)));
  assert.ok(!pts.some(p => /^Exhibit 1\b/.test(p.text)));
  assert.ok(pts.some(p => p.kind === "authority" && /286 Ga\. App\. 382/.test(p.text)));
  assert.ok(!pts.some(p => p.kind === "authority" && /550 U\.S\./.test(p.text)));
  const args = pts.filter(p => p.kind === "argument");
  assert.ok(args.some(p => /statute of limitations/.test(p.text)), "limitations is new");
  assert.ok(!args.some(p => /repeats the complaint/.test(p.text)), "the repeated point is not new");
});

test("findNew keeps answers, state is read-only, drafts", () => {
  const c = {};
  assert.equal(S.state(c).points.length, 0);
  assert.equal(c.surReply, undefined);
  assert.ok(S.findNew(c, { motionText: MOTION }).error);
  const { points } = S.findNew(c, { motionText: MOTION, replyText: REPLY, motionTitle: "Defendant's Motion to Dismiss", replyTitle: "Reply in Support" });
  const i = points.findIndex(p => /statute of limitations/.test(p.text));
  S.setPoint(c, i, { keep: true, answer: "Limitations was never raised in the motion and is waived for now; the claim accrued in June." });
  S.findNew(c, { motionText: MOTION, replyText: REPLY });
  assert.match(S.state(c).points[i].answer, /accrued in June/);
  assert.ok(S.warnings(c).some(w => /disfavor/.test(w)));
  const leave = S.leaveHtml(c, { party: "Plaintiff", other: "Defendant" });
  assert.match(leave, /Reply in Support/);
  assert.match(leave, /New exhibit or evidence: Exhibit 9: The affidavit/);
  assert.match(S.surReplyHtml(c), /accrued in June/);
  assert.match(S.surReplyHtml(c), /deny Defendant&#39;s Motion to Dismiss/);
});

test("supplemental authority: notice, 28(j) letter and word limit", () => {
  const c = {};
  assert.ok(S.addAuthority(c, {}).error);
  S.addAuthority(c, { cite: "Smith v. Jones, 999 F.4th 1 (11th Cir. 2026)", decidedOn: "2026-12-01" });
  assert.ok(S.warnings(c).some(w => /bears on the pending motion/.test(w)));
  S.setAuthority(c, 0, { pages: "Response at 6-8", reason: "word ".repeat(400) });
  assert.ok(S.warnings(c, { appeal: true }).some(w => /400 words; FRAP 28\(j\) limits/.test(w)));
  assert.match(S.noticeHtml(c, 0), /gives notice of supplemental authority.*Smith v\. Jones/);
  assert.match(S.noticeHtml(c, 0, { appeal: true }), /Rule of Appellate Procedure 28\(j\)/);
});
