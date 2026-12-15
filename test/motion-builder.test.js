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

test("discovery problems: unanswered, objection-only and 'will supplement' responses to our requests; theirs are skipped", () => {
  const c = {
    interrogatories: [
      { servedBy: "PLAINTIFF", number: 1, text: "Identify witnesses.", response: "" },
      { servedBy: "PLAINTIFF", number: 2, text: "State damages.", response: "Objection, overly broad." },
      { servedBy: "PLAINTIFF", number: 3, text: "Who owns the lot?", response: "Objection, vague. Subject to and without waiving, Defendant answers: Acme LLC." },
      { servedBy: "PLAINTIFF", number: 4, text: "When?", response: "May 2025." },
      { servedBy: "DEFENDANT", number: 5, text: "Their request", response: "" }
    ],
    documentRequests: [{ servedBy: "PLAINTIFF", text: "Photos.", response: "Will supplement." }],
    admissions: [{ text: "Admit the fence fell.", response: "" }]
  };
  const out = M.discoveryProblems(c, { ours: "PLAINTIFF" });
  assert.deepEqual(out.map(l => l.split(":")[0]), ["Interrogatory No. 1", "Interrogatory No. 2", "Request for Production No. 1", "Request for Admission No. 1"]);
  assert.match(out[0], /Response: \(no response\)/);
  assert.strictEqual(M.discoveryProblems(c, { ours: "PLAINTIFF", max: 2 }).length, 2);
  assert.deepEqual(M.discoveryProblems(c, { ours: "DEFENDANT" }).map(l => l.split(":")[0]), ["Interrogatory No. 5", "Request for Admission No. 1"]);
});

test("their protective order motion is found by name or tag and clipped", () => {
  assert.strictEqual(M.theirMotionText({}), "");
  const c = { documents: [
    { id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "Invoice" }] },
    { id: "Their PO motion", name: "Defendant's Motion for Protective   Order", tags: ["filing"], pages: [{ rawText: "Good cause  exists." }, { rawText: "Burdensome." }] }
  ] };
  assert.strictEqual(M.theirMotionText(c), "Good cause exists.\nBurdensome.");
  assert.strictEqual(M.theirMotionText(c, 5), "Good …");
});

test("the motion body numbers facts, letters argument headings, escapes text and skips empty parts", () => {
  const esc = s => String(s).replace(/</g, "&lt;");
  const html = M.bodyHtml({ introduction: "", facts: [{ text: "A <b>", cites: ["#[Exhibit 1]"] }], argument: [{ heading: "One", paragraphs: ["p1"] }, { heading: "", paragraphs: ["p2"] }], relief: "" }, { esc });
  assert.match(html, /1\. A &lt;b> #\[Exhibit 1\]/);
  assert.match(html, /<h4>A\. One<\/h4>/);
  assert.doesNotMatch(html, /<h4>B\./, "a section without a heading has no letter");
  assert.doesNotMatch(html, /CONCLUSION/);
  assert.doesNotMatch(html, /STATEMENT OF FACTS[\s\S]*STATEMENT OF FACTS/);
});

test("law the model wasn't offered is listed for checking, whatever its form", () => {
  const out = M.normalize({ introduction: "Under Fed. R. Civ. P. 37, 28 U.S.C. § 1927, Fla. Stat. § 57.105 and 550 U.S. 544.", facts: [], argument: [], relief: "" }, {}, [{ citation: "Fed. R. Civ. P. 37" }]);
  assert.deepEqual(out.unoffered.sort(), ["28 U.S.C. § 1927", "550 U.S. 544", "Fla. Stat. § 57.105"]);
  assert.deepEqual(M.normalize(null, {}, []).facts, []);
  assert.deepEqual(M.elements({}), []);
  assert.deepEqual(M.authorities({}, "nope", "GA"), []);
});

test("an objection followed by a real answer isn't a discovery problem, however the answer is worded", () => {
  const r = response => M.discoveryProblems({ interrogatories: [{ servedBy: "PLAINTIFF", text: "Q", response }] }, { ours: "PLAINTIFF" }).length;
  assert.strictEqual(r("Objection. Subject to and without waiving, Defendant states the lot is owned by Acme."), 0);
  assert.strictEqual(r("Objection. Without waiving the objection, Defendant admits."), 0);
  assert.strictEqual(r("Objection. Subject to the foregoing, Defendant produces the lease."), 0);
  assert.strictEqual(r("Objection, overly broad and unduly burdensome."), 1);
});
