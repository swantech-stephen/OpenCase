const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/settlement-agreement");
const EndCase = require("../modules/end-case");

const terms = { payer: "Acme Roofing, LLC", payee: "Jane Roe", amount: "$5,000", payBy: "2026-03-02", dismissDays: 5 };

test("the draft releases only this case, after payment, and our own draft raises no flags", () => {
  const html = A.bodyHtml(terms, { plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC", caseName: "Roe v. Acme" });
  assert.match(html, /\$5,000\.00/);
  assert.match(html, /March 2, 2026/);
  assert.match(html, /Once the Settlement Payment has been received and cleared/);
  assert.match(html, /with prejudice/);
  assert.doesNotMatch(html, /Confidentiality/);
  assert.match(A.bodyHtml({ ...terms, confidential: true }), /Confidentiality/);
  assert.deepEqual(A.check(html.replace(/<[^>]+>/g, " ")), []);
  assert.deepEqual(A.check(A.bodyHtml({ ...terms, confidential: true, lateRemedy: "both" }).replace(/<[^>]+>/g, " ")), []);
});

test("missing terms are named", () => {
  assert.equal(A.problems(A.clean({})).length, 3);
  assert.deepEqual(A.problems(A.clean(terms)), []);
});

test("their agreement: each risky term is flagged", () => {
  const theirs = "Plaintiff releases Defendant from any and all claims whatsoever, known or unknown, from the beginning of the world. "
    + "This release is effective upon execution. Defendant shall pay the sum of $5,000. Plaintiff shall indemnify and hold Defendant harmless. "
    + "Plaintiff shall keep the terms confidential and pay liquidated damages of $10,000 for any breach. Plaintiff will not disparage Defendant.";
  const ids = A.check(theirs).map(f => f.id);
  for (const id of ["broad-release", "unknown-claims", "release-before-payment", "no-payment-deadline", "confidentiality-penalty", "indemnity", "non-disparagement", "no-dismissal"]) assert.ok(ids.includes(id), id);
  const fair = "Defendant shall pay Plaintiff $5,000 within 30 days of signing. Upon receipt of payment, the parties release each other from the claims in the Action. Plaintiff shall dismiss the Action with prejudice. Neither party shall disparage the other.";
  assert.deepEqual(A.check(fair), []);
});

test("payment and dismissal dates go to the close-out checklist", () => {
  const c = {};
  const dates = A.closeOutDates(terms);
  assert.deepEqual(dates, { paymentDue: "2026-03-02", dismissalDue: "2026-03-07" });
  EndCase.update(c, dates);
  const list = EndCase.checklist(c);
  assert.equal(list.find(i => i.key === "payment").due, "2026-03-02");
  assert.equal(list.find(i => i.key === "dismissal").due, "2026-03-07");
  assert.equal(A.fromOffer({ from: "them", amount: 500000, terms: "30 days" }, { us: "Jane", them: "Acme" }).payer, "Acme");
});
