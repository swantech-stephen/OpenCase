const test = require("node:test");
const assert = require("node:assert/strict");
const PO = require("../modules/proposed-order");
const FP = require("../modules/filing-package");

const motionHtml = `<h3>MOTION TO COMPEL DISCOVERY</h3><p>Plaintiff Jane Doe, pro se, respectfully moves the Court to compel.</p>
  <h3>ARGUMENT</h3><p>They didn't answer.</p>
  <h3>CONCLUSION</h3><p>WHEREFORE, Plaintiff asks the Court to order Defendant to answer Interrogatories 3 and 5 within 14 days &amp; pay reasonable expenses.</p>
  <p>Respectfully submitted,</p><p>/s/ Jane Doe</p><h3>CERTIFICATE OF SERVICE</h3><p>I served it.</p>`;

test("which drafts are motions, and the order's title", () => {
  assert.equal(PO.isMotion({ title: "Motion to Compel Discovery" }), true);
  assert.equal(PO.isMotion({ title: "Response to Motion for Protective Order and Motion to Compel" }), true);
  assert.equal(PO.isMotion({ title: "Proposed Order on Motion to Compel Discovery" }), false);
  assert.equal(PO.isMotion({ title: "Interrogatories" }), false);
  assert.equal(PO.titleFor("Motion to Compel Discovery (2)"), "Proposed Order on Motion to Compel Discovery");
});

test("the relief is taken word for word from the motion, and the movant from its opening", () => {
  assert.equal(PO.reliefOf(motionHtml), "WHEREFORE, Plaintiff asks the Court to order Defendant to answer Interrogatories 3 and 5 within 14 days & pay reasonable expenses.");
  assert.equal(PO.reliefOf("<h3>CONCLUSION</h3><p>The motion should be granted.</p><p>Respectfully submitted,</p>"), "The motion should be granted.");
  assert.equal(PO.reliefOf("<p>No conclusion here.</p>"), "");
  assert.equal(PO.movantOf(motionHtml), "Plaintiff Jane Doe");
  assert.equal(PO.movantOf("<p>Comes now the party.</p>", "Plaintiff"), "Plaintiff");
});

test("the order grants the motion, quotes the relief marked to check, or marks where it goes", () => {
  const h = PO.bodyHtml({ motionTitle: "Motion to Compel Discovery", movant: "Plaintiff Jane Doe", relief: "WHEREFORE, compel <answers>." });
  assert.match(h, /on Plaintiff Jane Doe's Motion to Compel Discovery/);
  assert.match(h, /Motion to Compel Discovery is GRANTED/);
  assert.match(h, /compel &lt;answers&gt;\. \[Check:/);
  assert.match(h, /SO ORDERED/);
  assert.match(PO.bodyHtml({ motionTitle: "Motion" }), /\[State the relief the motion asks for/);
});

test("the filing package counts a proposed order draft for the motion", () => {
  const motion = { title: "Motion to Compel Discovery" };
  const without = FP.checks("Motion to compel", { caseData: { drafts: [motion] }, title: motion.title }).find(c => c.id === "proposed-order");
  assert.equal(without.ok, false);
  const withOrder = FP.checks("Motion to compel", { caseData: { drafts: [{ title: "Proposed Order on Motion to Compel Discovery" }, motion] }, title: motion.title }).find(c => c.id === "proposed-order");
  assert.equal(withOrder.ok, true);
});
