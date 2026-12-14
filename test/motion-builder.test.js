const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/motion-builder");
const D = require("../modules/demo-cases");
const pigs = () => JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));

test("authorities are the motion's rule for the jurisdiction plus statutes saved to the case", () => {
  const c = pigs();
  assert.deepEqual(M.authorities(c, "summary", "US").map(a => a.citation), ["Fed. R. Civ. P. 56"]);
  assert.deepEqual(M.authorities(c, "limine", "US").map(a => a.citation).slice(0, 2), ["Fed. R. Evid. 401", "Fed. R. Evid. 403"]);
  c.statutes = [{ citation: "O.C.G.A. § 51-9-1", title: "Trespass" }];
  assert.deepEqual(M.authorities(c, "dismiss", "GA").map(a => a.citation), ["O.C.G.A. § 9-11-12", "O.C.G.A. § 51-9-1"]);
  assert.deepEqual(M.authorities(c, "compel", "FL").map(a => a.citation), ["O.C.G.A. § 51-9-1"], "no rule offered that OpenCase doesn't have");
});

test("the prompt lists only cited facts and the offered authorities", () => {
  const c = pigs();
  const msgs = M.buildMessages(c, "compel", { jurisdiction: { id: "GA", name: "Georgia" }, role: "plaintiff" });
  const u = msgs[1].content;
  assert.match(u, /O\.C\.G\.A\. § 9-11-37/);
  assert.match(u, /#\[Exhibit 1, Pg 1\]/);
  assert.doesNotMatch(u, /F2\. /, "a fact with no citation isn't offered");
  assert.match(u, /DISCOVERY PROBLEMS/);
});

test("normalize drops facts with no real citation, unwraps bad tags and lists law that wasn't offered", () => {
  const c = pigs();
  const offered = M.authorities(c, "summary", "GA");
  const out = M.normalize({
    introduction: "Plaintiff moves under O.C.G.A. § 9-11-56 and Smith v. Jones, 123 Ga. App. 456.",
    facts: [{ text: "The straw house cost $412.", cites: ["#[Exhibit 1, Pg 1]"] }, { text: "Made-up fact.", cites: ["#[Exhibit 99]"] }, { text: "No cite at all.", cites: [] }],
    argument: [{ heading: "No dispute", paragraphs: ["Admitted #[Exhibit 1, Pg 1] and #[Exhibit 42, Pg 9]."] }],
    relief: "Grant summary judgment."
  }, c, offered);
  assert.deepEqual(out.facts, [{ text: "The straw house cost $412.", cites: ["#[Exhibit 1, Pg 1]"] }]);
  assert.equal(out.argument[0].paragraphs[0], "Admitted #[Exhibit 1, Pg 1] and.");
  assert.equal(out.dropped, 2);
  assert.equal(out.droppedFacts, 2);
  assert.deepEqual(out.unoffered, ["123 Ga. App. 456"]);
  const html = M.bodyHtml(out);
  assert.match(html, /STATEMENT OF FACTS/);
  assert.match(html, /1\. The straw house cost \$412\. #\[Exhibit 1, Pg 1\]/);
});
