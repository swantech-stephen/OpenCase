const test = require("node:test");
const assert = require("node:assert");
const SOF = require("../modules/statement-of-facts");

const caseData = {
  caseInfo: { plaintiff: "Jordan Lee", defendant: "Acme Roofing, LLC" },
  timeline: [
    { date: "2025-03-09", event: "No one from Acme Roofing, LLC came out. #[Exhibit 1, Pg 2]" },
    { date: "2025-03-02", event: "Jordan Lee called Acme Roofing, LLC about the leak. #[Exhibit 1, Pg 1]" },
    { date: "2025-04-01", event: "The ceiling fell in (Exhibit 2, Pg 1)." },
    { date: "2025-03-15", event: "Acme Roofing, LLC received the letter.", responseSource: "Answer, Pg 3", status: "Admitted" },
    { date: "2025-03-20", event: "Acme promised a refund.", requestSource: "Complaint, Pg 4" },
    { date: "2025-03-21", event: "I was scared the whole night and called my sister.", kind: "testimony" },
    { date: "", event: "The house was built in 1990. #[Exhibit 3, Pg 1]" }
  ]
};

test("sentences: date first, cite before the period, party names as roles", () => {
  const parties = [{ label: "Plaintiff", names: ["Jordan Lee"] }, { label: "Defendant", names: ["Acme Roofing, LLC"] }];
  assert.equal(SOF.sentence(caseData.timeline[1], parties), "On March 2, 2025, Plaintiff called Defendant about the leak (Exhibit 1, Pg 1).");
  assert.equal(SOF.sentence(caseData.timeline[2], parties), "On April 1, 2025, the ceiling fell in (Exhibit 2, Pg 1).");
  assert.equal(SOF.sentence(caseData.timeline[3], parties), "On March 15, 2025, Defendant received the letter (Answer, Pg 3).");
  assert.equal(SOF.sentence(caseData.timeline[6], parties), "The house was built in 1990 (Exhibit 3, Pg 1).");
});

test("only sourced facts, in date order, a paragraph a month; the rest are listed as left out", () => {
  const b = SOF.build(caseData);
  assert.equal(b.paragraphs.length, 3);
  assert.match(b.paragraphs[0][0], /^On March 2, 2025/);
  assert.match(b.paragraphs[0][2], /^On March 15, 2025/);
  assert.match(b.paragraphs[1][0], /^On April 1, 2025/);
  assert.match(b.paragraphs[2][0], /^The house was built/);
  assert.deepEqual(b.left.map(l => l.status).sort(), ["pleaded", "testimony"]);
});

test("html and text", () => {
  const h = SOF.html(caseData);
  assert.match(h, /STATEMENT OF FACTS/);
  assert.match(h, /data-sof-note="1"/);
  assert.match(h, /only alleged in a pleading/);
  assert.match(SOF.text(caseData), /Left out \(2\):\n- Acme promised a refund/);
  assert.match(SOF.html({ timeline: [] }), /No facts with a source yet/);
});
