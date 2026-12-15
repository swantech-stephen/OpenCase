// Ingest bugs found in review: skipped numbers, "Answer and Counterclaim" titles, both sides' copies of a request,
// and a second set that restarts at No. 1.
const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/complaint-ingest");
const A = require("../modules/answer-ingest");
const D = require("../modules/discovery-ingest");

test("a complaint with a skipped paragraph number keeps the rest", () => {
  const t = "FACTS\n1. Plaintiff rented the house.\n2. Defendant is the landlord.\n3. Plaintiff paid rent.\n5. The roof leaked.\n6. Defendant refused to repair it.";
  assert.deepStrictEqual(C.paragraphs([{ page: 1, text: t }]).map(p => p.number), [1, 2, 3, 5, 6]);
});

test("an answer titled ANSWER AND COUNTERCLAIM still gives its responses", () => {
  const pages = [{ page: 1, text: "DEFENDANT'S ANSWER AND COUNTERCLAIM\n1. Admitted.\n2. Denied.\nCOUNTERCLAIM\n1. Plaintiff owes money, which plaintiff admits." }];
  assert.deepStrictEqual(A.paragraphResponses(pages).map(r => [r.paragraph, r.status]), [[1, "Admitted"], [2, "Denied"]]);
});

test("a response goes on the side the review names, not the other side's copy of the same request", () => {
  const q = "State the name and address of every person with knowledge of the facts alleged in the complaint.";
  const cd = { partyRole: "PLAINTIFF", interrogatories: [
    { id: "a", text: q, response: "", servedBy: "PLAINTIFF", status: "Pending" },
    { id: "b", text: q, response: "", servedBy: "DEFENDANT", status: "Pending" }] };
  const r = D.extractFromPages([{ page: 1, text: `FIRST INTERROGATORIES\nINTERROGATORY NO. 1: ${q}\nANSWER: John Smith.` }]);
  const props = D.toProposals(r.items, cd, r.servedBy);
  D.applyItems(cd, props.filter(p => p.selected), { servedBy: "DEFENDANT", newId: () => "n" });
  assert.deepStrictEqual(cd.interrogatories.map(i => i.response), ["", "John Smith."]);
});

test("a response to No. 1 of a second set fills the one still waiting, not the first set's", () => {
  const cd = { partyRole: "PLAINTIFF", admissions: [], timeline: [
    { event: "Admit that you signed the lease.", response: "Admitted.", status: "Admitted", servedBy: "DEFENDANT", number: 1 },
    { event: "Admit that you received the notice.", response: "", status: "Pending", servedBy: "DEFENDANT", number: 1 }] };
  const item = { kind: "admissions", number: 1, text: "", response: "Denied.", responseOnly: true };
  const [p] = D.toProposals([item], cd, "DEFENDANT");
  assert.strictEqual(p.duplicateIndex, 1);
});

test("labelled requests that skip ahead (Nos. 1, 2, 7, 8) are all read", () => {
  const t = "INTERROGATORY NO. 1: State your name.\nINTERROGATORY NO. 2: State your address. See also Interrogatory No. 14.\nINTERROGATORY NO. 7: State your employer.\nINTERROGATORY NO. 8: State your income.";
  assert.deepStrictEqual(D.extractFromPages([{ page: 1, text: t }]).items.map(i => i.number), [1, 2, 7, 8]);
});
