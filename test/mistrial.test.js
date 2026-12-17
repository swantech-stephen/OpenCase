const test = require("node:test");
const assert = require("node:assert");
const X = require("../modules/mistrial");
const T = require("../modules/trial-errors");

test("reviews mistrial events and what to do next", () => {
  const c = {};
  assert.ok(X.add(c, { what: "" }).error);
  X.add(c, { kind: "insurance", what: "Counsel said my insurer paid", day: "2099-03-01", objectedOn: "2099-03-01", motionOn: "2099-03-01", curative: "given", ruling: "denied" });
  X.add(c, { kind: "juror", what: "A juror talked to the defendant", day: "2099-03-02" });
  X.add(c, { kind: "settlement", what: "Witness mentioned our offer", day: "2099-03-03", objectedOn: "2099-03-03" });
  X.add(c, { kind: "outburst", what: "Shouting", day: "2099-03-04", objectedOn: "2099-03-04", motionOn: "2099-03-04", ruling: "granted" });
  const ga = new Map(X.review(c, { law: "GA" }).map(r => [r.id, r]));
  assert.equal(ga.get("M1").status, "renew");
  assert.equal(ga.get("M2").status, "act-now");
  assert.equal(ga.get("M3").status, "no-motion");
  assert.equal(ga.get("M4").status, "granted");
  assert.equal(X.review(c, { law: "US" })[0].status, "preserved", "outside Georgia a denied motion is preserved");
  X.edit(c, "M1", { renewedOn: "2099-03-01" });
  assert.equal(X.review(c, { law: "GA" })[0].status, "preserved");
  assert.match(X.scriptText(c, "M1", { law: "GA" }), /O\.C\.G\.A\. § 24-4-411/);
  assert.match(X.scriptText(c, "M2"), /question the juror/);
  assert.match(X.motionHtml(c, "M3", { law: "US", party: "Plaintiff" }), /Fed\. R\. Evid\. 408/);
  assert.ok(X.remedies("argument").some(t => /rebuke/.test(t)));
  assert.match(X.warnings(c, { law: "GA" }).join(" "), /not legal advice/);
});

test("denied and missed mistrial motions show up in Trial errors", () => {
  const c = {};
  X.add(c, { kind: "insurance", what: "Counsel said my insurer paid", day: "2099-03-01", objectedOn: "2099-03-01", motionOn: "2099-03-01", ruling: "denied" });
  X.add(c, { kind: "outburst", what: "Shouting", day: "2099-03-04", objectedOn: "2099-03-04", motionOn: "2099-03-04", ruling: "granted" });
  const rows = T.candidates(c, { law: "US" }).filter(r => r.source === "mistrial");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].preservation, "preserved");
  assert.match(rows[0].title, /Mistrial denied after mention of insurance/);
});
