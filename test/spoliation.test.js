const test = require("node:test");
const assert = require("node:assert");
const PL = require("../modules/preservation-letters");
const S = require("../modules/spoliation");

function caseWithLetter() {
  const c = { correspondence: [] };
  const { letter } = PL.add(c, { recipient: "Acme Roofing, LLC", role: "party", items: ["Security camera video of the job site", "Text messages with the crew"] });
  PL.markSent(c, letter.id, { date: "2026-02-01", method: "Certified mail" });
  return c;
}

test("items come from sent letters, default to never produced, and keep their marks", () => {
  const c = caseWithLetter();
  const list = S.items(c);
  assert.equal(list.length, 2);
  assert.equal(list[0].state, "missing");
  assert.equal(list[0].esi, true);
  assert.ok(S.mark(c, "PL1#0", { state: "lost", lostOn: "2026-02-20", how: "Recorded over after 30 days", prejudice: "It showed the crew leaving without flashing" }).item);
  assert.ok(S.mark(c, "PL9#0", { state: "lost" }).error);
  assert.ok(S.mark(c, "PL1#0", { lostOn: "Feb 20" }).error);
  S.mark(c, "PL1#1", { state: "produced" });
  assert.deepEqual(S.gone(c).map(i => i.key), ["PL1#0"]);
  const tl = S.timeline(S.gone(c)[0]);
  assert.deepEqual(tl.map(e => e.date), ["2026-02-01", "2026-02-20"]);
});

test("gaps: loss before notice, missing prejudice, and intent for the strongest remedies", () => {
  const c = caseWithLetter();
  S.mark(c, "PL1#0", { state: "lost", lostOn: "2026-01-15" });
  S.mark(c, "PL1#1", { state: "kept" });
  S.setRemedies(c, ["inference"]);
  const g = S.gaps(c, "US").join(" ");
  assert.match(g, /before the letter/);
  assert.match(g, /how losing it hurts/);
  assert.match(g, /37\(e\)\(2\)/);
  assert.doesNotMatch(S.gaps(c, "GA").join(" "), /37\(e\)\(2\)/);
});

test("the motion cites the letter for every notice statement and asks for the remedies chosen", () => {
  const c = caseWithLetter();
  S.mark(c, "PL1#0", { state: "lost", lostOn: "2026-02-20", how: "Recorded over", prejudice: "It showed the roof work" });
  S.mark(c, "PL1#1", { state: "missing", source: "Resp. to Req. for Produc. No. 4" });
  S.setRemedies(c, ["inference", "fees"]);
  const html = S.motionBody(c, { law: "US", filer: "Plaintiff", other: "Defendant" });
  assert.match(html, /Fed\. R\. Civ\. P\. 37\(e\)/);
  assert.match(html, /Preservation Letter PL1, dated February 1, 2026/);
  assert.match(html, /after the request to preserve it/);
  assert.match(html, /Resp\. to Req\. for Produc\. No\. 4/);
  assert.match(html, /presume the lost evidence was unfavorable/);
  assert.doesNotMatch(html, /default judgment/);
  assert.match(S.instructionHtml(c, { law: "GA", party: "Acme" }), /may presume/);
  assert.match(S.motionBody(c, { law: "GA" }), /24-14-22/);
});
