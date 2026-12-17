const test = require("node:test");
const assert = require("node:assert");
const RC = require("../modules/record-cites");

const caseData = {
  documents: [
    { id: "Exhibit 1", tags: ["evidence"], pages: [{ rawText: "March 2: called Acme office about the leak." }, { rawText: "March 9: still waiting. No one from Acme came out." }] },
    { id: "Exhibit 2", tags: ["evidence"], pages: [{ rawText: "" }] }
  ]
};

test("finds cites in every style, with the sentence and the claim without them", () => {
  const text = "I. FACTS\nPlaintiff called Acme on March 2. #[Exhibit 1, Pg 1] No one came out (Ex. 1 at 2). See Smith v. Jones, 1 F.3d 2. The roof was inspected in 2024 (Exhibit 9, Pg 1). Acme was told, Exhibit 1, Pg 3.";
  const c = RC.claims(text);
  assert.deepEqual(c.map(x => x.ref), ["Exhibit 1, Pg 1", "Exhibit 1, Pg 2", "Exhibit 9, Pg 1", "Exhibit 1, Pg 3"]);
  assert.equal(c[0].claim, "Plaintiff called Acme on March 2.");
  assert.equal(c[1].claim, "No one came out.");
  assert.equal(c[2].claim, "The roof was inspected in 2024.");
  assert.equal(c[3].claim, "Acme was told.");
});

test("refOf reads the short forms", () => {
  assert.equal(RC.refOf("Ex. 3 at 2"), "Exhibit 3, Pg 2");
  assert.equal(RC.refOf("see Exh. 4, p. 7"), "Exhibit 4, Pg 7");
  assert.equal(RC.refOf("Compl. at 5"), "Complaint, Pg 5");
  assert.equal(RC.refOf("Answer"), "Answer");
});

test("target: the cited page, or why the cite points at nothing", () => {
  assert.equal(RC.target(caseData, "Exhibit 1, Pg 2").text, "March 9: still waiting. No one from Acme came out.");
  assert.match(RC.target(caseData, "Exhibit 1, Pg 3").error, /has 2 pages, so there is no Pg 3/);
  assert.match(RC.target(caseData, "Exhibit 9, Pg 1").error, /No document "Exhibit 9"/);
});

test("verify: a supporting quote has to be on the page", () => {
  const page = "March 9: still waiting. No one from Acme came out.";
  assert.equal(RC.verify({ verdict: "supported", quote: "No one from Acme came out", reason: "It says so." }, page).verdict, "supported");
  assert.equal(RC.verify({ verdict: "supported", quote: "Acme refused to come", reason: "" }, page).verdict, "unverified");
  assert.equal(RC.verify({ verdict: "not_supported", quote: "x", reason: "It's about March 9." }, page).quote, "");
  assert.equal(RC.verify({ verdict: "maybe" }, page).verdict, "unverified");
  const msgs = RC.messages({ claim: "No one came out." }, { label: "Exhibit 1, Pg 2", text: page });
  assert.match(msgs[1].content, /It cites: Exhibit 1, Pg 2/);
});

test("summary and problems", () => {
  const r = [{ verdict: "supported" }, { verdict: "partly" }, { verdict: "bad_cite" }, { verdict: "unverified" }];
  assert.equal(RC.summary(r), "1 of 4 supported, 1 partly supported, 1 cite points at nothing, 1 couldn't confirm");
  assert.equal(RC.problems(r).length, 2);
  assert.equal(RC.summary([]), "No record citations found in this draft.");
});
