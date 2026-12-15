const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/consult-packet");

const caseData = () => ({
  partyRole: "plaintiff",
  caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "26-CV-1", county: "Fulton", courtType: "State Court" },
  counts: [{ title: "Breach of contract", description: "Bob didn't repay the loan." }],
  timeline: [
    { date: "2025-03-01", event: "Ann paid Bob $500. #[Exhibit 2, Pg 1]", status: "Admitted" },
    { date: "2025-01-02", event: "They signed the loan. #[Exhibit 2, Pg 2-3] #[Exhibit 1]", status: "Pending" }
  ],
  documents: [
    { id: "Exhibit 1", name: "texts.pdf", tags: ["evidence"], userDescription: "Texts", pages: [{ rawText: "a" }] },
    { id: "Exhibit 2", name: "loan.pdf", tags: ["evidence"], userDescription: "Loan agreement", pages: [{}, {}, {}] }
  ]
});

test("questions are the person's, in their order", () => {
  const cd = caseData();
  const a = C.addQuestion(cd, "Should I ask for a jury?");
  C.addQuestion(cd, "What's my deadline to respond?");
  C.moveQuestion(cd, a.id, 1);
  assert.deepEqual(C.build(cd).questions, ["What's my deadline to respond?", "Should I ask for a jury?"]);
  C.removeQuestion(cd, a.id);
  assert.equal(C.build(cd).questions.length, 1);
});

test("key exhibits come from the chronology's citations, with the pages", () => {
  const p = C.build(caseData());
  assert.equal(p.exhibits[0].label, "Exhibit 2");
  assert.deepEqual(p.exhibits[0].pages, [1, 2, 3]);
  assert.deepEqual(C.citedPages(p).filter(x => x.label === "Exhibit 1"), [{ label: "Exhibit 1", page: 1 }]);
});

test("the chronology is in date order and the HTML has every section and the note", () => {
  const p = C.build(caseData(), { today: new Date("2026-01-01") });
  assert.equal(p.timeline[0].date, "2025-01-02");
  const h = C.html(p);
  for (const s of ["Questions for the lawyer", "The case", "Claims", "Key exhibits", "Chronology", "no legal opinion", "Case No. 26-CV-1"]) assert.ok(h.includes(s), s);
});

test("chosen exhibits win over the guess", () => {
  const cd = caseData();
  C.data(cd).exhibits = ["Exhibit 1"];
  assert.deepEqual(C.build(cd).exhibits.map(x => x.label), ["Exhibit 1"]);
});

test("a defendant's packet says so (the role is stored as DEFENDANT), and is dated the local day", () => {
  const cd = { ...caseData(), partyRole: "DEFENDANT" };
  const p = C.build(cd);
  assert.equal(p.caption.side, "Defendant");
  assert.match(C.html(p), /I am the defendant\./);
  const { execFileSync } = require("child_process");
  const out = execFileSync(process.execPath, ["-e", `
    const C = require(${JSON.stringify(require("path").join(__dirname, "..", "modules", "consult-packet"))});
    const p = C.build({ caseInfo: {}, timeline: [], exhibits: [] }, { today: new Date(Date.UTC(2026, 2, 3, 2, 30)) });
    console.log(p.prepared);
  `], { env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.match(out, /2026-03-02|March 2, 2026/);
});
