const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/rule-12");
const DeadlineRules = require("../modules/deadline-rules");

test("state is read-only; defenses and arguments are cleaned", () => {
  const c = {};
  assert.equal(R.state(c).defenses.venue.applies, "unsure");
  assert.equal(c.rule12, undefined);
  R.setDefense(c, "venue", { applies: "yes" });
  assert.equal(c.rule12.defenses.venue.raised, true, "yes marks it raised");
  R.setDefense(c, "venue", { raised: false });
  assert.equal(R.state(c).defenses.venue.raised, false);
  assert.ok(R.addArg(c, {}).error);
  R.addArg(c, { ground: "nope", text: "No facts" });
  assert.equal(R.state(c).args[0].ground, "claim");
});

test("moving side: waivable defenses at risk, standards, outline", () => {
  const c = {};
  R.setDefense(c, "personal", { applies: "yes", raised: false });
  R.setDefense(c, "claim", { applies: "yes" });
  for (const k of ["subject", "venue", "process", "service", "joinder"]) R.setDefense(c, k, { applies: "no" });
  assert.deepEqual(R.atRisk(c).map(r => r.key), ["personal"]);
  const w = R.warnings(c);
  assert.ok(w.some(x => /Lack of personal jurisdiction applies but isn't checked as raised.*Rule 12\(g\)\(2\) and 12\(h\)\(1\)/.test(x)));
  assert.ok(w.some(x => /Twombly, Iqbal/.test(x)));
  assert.ok(R.warnings(c, { law: "GA" }).some(x => /notice pleading/.test(x)));
  const html = R.outlineHtml(c, { party: "Defendant" });
  assert.match(html, /failure to state a claim \(Fed\. R\. Civ\. P\. 12\(b\)\(6\)\)/);
  assert.match(html, /I\. Failure to state a claim/);
  assert.match(html, /Ashcroft v\. Iqbal/);
  assert.match(R.outlineHtml(c, { law: "GA" }), /Austin v\. Clark/);
  R.set(c, { vehicle: "judgment" });
  assert.match(R.outlineHtml(c), /judgment on the pleadings under Fed\. R\. Civ\. P\. 12\(c\)/);
});

test("responding side: 21-day amendment window, factual arguments, response", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  R.set(c, { side: "responding", servedOn: "2027-03-01" });
  assert.equal(R.amendDue(c), "2027-03-22");
  assert.equal(R.amendDue(c, { law: "GA" }), "");
  R.addArg(c, { ground: "claim", text: "The complaint fails to allege any facts showing intent." });
  R.addArg(c, { ground: "venue", text: "Venue is improper in this district." });
  const w = R.warnings(c, { today: "2027-03-05" });
  assert.ok(w.some(x => /without permission until 2027-03-22/.test(x)));
  assert.ok(w.some(x => /1 of their argument says the complaint lacks facts/.test(x)));
  assert.ok(w.some(x => /2 arguments have no response/.test(x)));
  assert.ok(R.warnings(c, { today: "2027-04-01" }).some(x => /ended 2027-03-22/.test(x)));
  R.setArg(c, 0, { amend: true });
  R.setArg(c, 1, { response: "Defendant waived venue by answering first." });
  const html = R.responseHtml(c);
  assert.match(html, /will amend the complaint/);
  assert.match(html, /II\. Improper venue/);
  assert.match(html, /asks leave to amend/);
  const e = DeadlineRules.list(c, { now: "2027-03-02" }).find(x => x.id === "rule12-amend");
  assert.equal(e && e.due, "2027-03-22");
});
