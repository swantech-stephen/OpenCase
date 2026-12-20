const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const GuidedStart = require("../modules/guided-start");

test("a new case is one nothing has been entered in", () => {
  assert.equal(GuidedStart.isNew({ caseInfo: {}, timeline: [], documents: [] }), true);
  assert.equal(GuidedStart.isNew({ caseInfo: { plaintiff: "Jo" } }), false);
  assert.equal(GuidedStart.isNew({ timeline: [{ event: "x" }] }), false);
});

test("apply writes only what was filled in and reports what changed", () => {
  const c = { partyRole: "PLAINTIFF", caseInfo: { county: "Fulton" } };
  const changed = GuidedStart.apply(c, { side: "DEFENDANT", plaintiff: " Acme LLC ", defendant: "", county: "", jurisdiction: "GA" });
  assert.deepEqual(changed.sort(), ["jurisdiction", "plaintiff", "side"]);
  assert.equal(c.partyRole, "DEFENDANT");
  assert.equal(c.caseInfo.plaintiff, "Acme LLC");
  assert.equal(c.caseInfo.county, "Fulton");
  assert.deepEqual(GuidedStart.apply(c, { side: "" }), []);
  assert.equal(c.partyRole, "DEFENDANT");
});

// The guide helps people organize their own papers. Its wording must never read as advice about what to do in a
// case, a promise about the outcome, or SuperSuit acting as a lawyer.
test("the guided start's wording gives no legal advice", () => {
  const files = ["modules/guided-start.js", "modules/open-guided-start.js", "modules/guided-tour.js"];
  const text = files.map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n")
    .split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");   // code comments aside
  const banned = [
    /\byou should\b/i, /\bwe recommend\b/i, /\bwe suggest\b/i, /\byour best (option|move|strategy)\b/i,
    /\b(will|going to) win\b/i, /\bguarantee/i, /\byour (lawyer|attorney)\b(?! )/i, /\bact(s|ing)? as your (lawyer|attorney)\b/i,
    /\blegal strategy\b/i, /\bwhat you must\b/i, /\byou have a (strong|good|winning) case\b/i
  ];
  banned.forEach(re => assert.doesNotMatch(text, re, `wording matches ${re}`));
  // The notice says plainly what it is and isn't
  const notice = GuidedStart.NOTICE.join(" ");
  assert.match(notice, /not a law firm or a lawyer/);
  assert.match(notice, /nothing in it is legal advice/);
  assert.match(notice, /licensed attorney/);
});
