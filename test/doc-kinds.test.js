// What kind of paper a document looks like (#1199): each reader's kind from sample text, nothing for an ordinary
// letter, "not this" and "read" remembered on the document, and the agent's document list saying so.
const test = require("node:test");
const assert = require("node:assert");
const K = require("../modules/doc-kinds");
const DocBrowser = require("../modules/doc-browser");

const SAMPLES = {
  paystub: `ACME FARMS LLC  EARNINGS STATEMENT\nPay Period: 03/01/2026 - 03/15/2026   Pay Date: 03/20/2026\nRegular Hours 80.00 Rate 18.50  Gross Pay 1,480.00\nFederal Income Tax 120.00  Social Security 91.76  Medicare 21.46\nNet Pay 1,180.20   YTD Gross 7,400.00`,
  bank: `First Valley Bank  Statement Period 02/01/2026 through 02/28/2026\nAccount Number ****4421\nBeginning Balance $2,310.44\nDeposits and Other Credits 3,200.00\nWithdrawals and Other Debits 2,987.11\nChecks Paid  #1043 450.00\nEnding Balance $2,523.33`,
  eob: `EXPLANATION OF BENEFITS  THIS IS NOT A BILL\nMember: R. Example  Claim 88812\nDate of Service 01/12/2026  Procedure Code 99213\nAmount Billed $240.00  Allowed Amount $112.00  Plan Paid $89.60\nPatient Responsibility $22.40`,
  lease: `RESIDENTIAL LEASE AGREEMENT\nThis lease is between Pat Owner (Landlord) and Sam Renter (Tenant).\nThe term of this lease commences on June 1, 2026.\nMonthly rent shall be $1,250.00, due on the first.\nTenant shall pay a security deposit of $1,250.00.`,
  insurance: `HOMEOWNERS POLICY DECLARATIONS\nNamed Insured: Jordan Sample\nPolicy Number: HO-4471-2290  Policy Period: 03/15/2026 to 03/15/2027\nCoverage A - Dwelling $325,000\nAll Perils Deductible $1,000\nTotal Annual Premium $1,842.00`,
  textshot: `Messages\nMom\niMessage\nToday 9:41 AM\nDid you get the papers from the landlord?\nYes, he wants it by Friday\nDelivered\nText Message`
};
const LETTER = `Dear Ms. Example,\nThank you for your letter of March 3. We have reviewed your request and will respond within thirty days.\nSincerely,\nCustomer Relations`;

test("each sample is guessed as its own kind, first", () => {
  for (const [kind, text] of Object.entries(SAMPLES)) {
    const g = K.guess(text);
    assert.ok(g.length, `nothing for ${kind}`);
    assert.strictEqual(g[0].kind, kind, `${kind} guessed as ${g[0].kind}`);
    assert.ok(g[0].why.length >= 2 && g[0].open && g[0].tool);
  }
});

test("an ordinary letter, a short page or nothing is no kind", () => {
  assert.deepStrictEqual(K.guess(LETTER), []);
  assert.deepStrictEqual(K.guess("Net pay"), []);
  assert.deepStrictEqual(K.guess(""), []);
  assert.deepStrictEqual(K.guess("The landlord and the tenant talked about the lease for a long while, nothing else at all."), [], "one weak kind of word isn't enough");
});

test("not this and read are remembered on the document", () => {
  const doc = { id: "Exhibit 1", pages: [{ rawText: SAMPLES.paystub }] };
  assert.strictEqual(K.suggest(doc).kind, "paystub");
  assert.ok(K.mark(doc, "paystub", "skip").ok);
  assert.strictEqual(K.suggest(doc), null);
  assert.deepStrictEqual(doc.readerSkip, ["paystub"]);
  const doc2 = { pages: [{ rawText: SAMPLES.lease }] };
  K.mark(doc2, "lease", "done");
  assert.strictEqual(K.suggest(doc2), null);
  assert.match(K.mark(doc2, "spaceship", "done").error, /No such kind/);
});

test("the agent's document list says what a document looks like", () => {
  const caseData = { documents: [
    { id: "Exhibit 1", tags: ["evidence"], pages: [{ rawText: SAMPLES.bank }] },
    { id: "Exhibit 2", tags: ["evidence"], pages: [{ rawText: LETTER }] }
  ] };
  const r = DocBrowser.runTool(caseData, "list_documents", {});
  assert.match(r.documents[0].looksLike, /bank or card statement; the find_payments tool reads it into Payments/);
  assert.strictEqual(r.documents[1].looksLike, undefined);
});

test("a court filing about a lease or a letter about a policy isn't offered a reader", () => {
  const complaint = `IN THE MAGISTRATE COURT OF EXAMPLE COUNTY\nSAM RENTER, Plaintiff,\nv.\nPAT OWNER, Defendant.\nCivil Action No. 26-MV-0101\nCOMPLAINT\nCOMES NOW Plaintiff. Under the residential lease agreement the Landlord kept the security deposit of $1,250.00. Monthly rent of $1,250.00 was paid by the Tenant.`;
  assert.deepStrictEqual(K.guess(complaint), []);
  const denial = `Re: Your claim 4471\nPolicy Number: HO-4471-2290\nNamed Insured: Jordan Sample\nWe have reviewed your claim. Your deductible of $1,000 applies and the premium is paid through March.`;
  assert.ok(!K.guess(denial).some(g => g.kind === "insurance"));
  assert.ok(K.isFiling(complaint) && !K.isFiling(SAMPLES.lease));
});
