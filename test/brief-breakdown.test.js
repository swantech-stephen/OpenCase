const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/brief-breakdown");

const brief = [
  { label: "Discovery 3, Pg 1", text: "MOTION FOR SUMMARY JUDGMENT\nPlaintiff never paid the March invoice. See Ex. 4.\nUnder Smith v. Jones, 123 Ga. 45 (1999), a party who fails to pay forfeits the contract." },
  { label: "Discovery 3, Pg 2", text: "Summary judgment is proper where no genuine issue of material fact exists." }
];

test("only claims quoted word for word from the brief are kept, each with the page it is on", () => {
  const claims = B.acceptClaims({ claims: [
    { quote: "Plaintiff never paid the March invoice.", type: "fact", page: "Discovery 3, Pg 2", cites: ["Ex. 4"] },
    { quote: "Plaintiff  never paid the March invoice.", type: "fact", page: "", cites: [] },        // duplicate
    { quote: "Defendant delivered everything on time and in full.", type: "fact", page: "Discovery 3, Pg 1", cites: [] }, // made up
    { quote: "Summary judgment is proper where no genuine issue of material fact exists.", type: "law", page: "Discovery 3, Pg 2", cites: [] }
  ] }, brief);
  assert.equal(claims.length, 2);
  assert.equal(claims[0].page, "Discovery 3, Pg 1");
  assert.deepEqual(claims[0].cites, ["Ex. 4"]);
  assert.equal(claims[1].type, "law");
});

test("a fact check counts only with a word-for-word quote from a record page it read, never the brief", () => {
  const claim = { quote: "Plaintiff never paid the March invoice.", cites: [], page: "Discovery 3, Pg 1" };
  const read = [
    { label: "Discovery 3, Pg 1", text: brief[0].text },
    { label: "Exhibit 4, Pg 1", text: "Bank statement. March 14: payment of $2,400 to Acme Roofing, invoice 1042." }
  ];
  const ok = B.acceptCheck({ verdict: "contradicted", page: "Exhibit 4, Pg 1", quote: "March 14: payment of $2,400 to Acme Roofing", note: "Shows the payment." }, read, "Discovery 3");
  assert.equal(ok.status, "contradicted");
  assert.equal(ok.checkedPage, "Exhibit 4, Pg 1");
  const fromBrief = B.acceptCheck({ verdict: "supported", page: "Discovery 3, Pg 1", quote: "Plaintiff never paid the March invoice.", note: "" }, read, "Discovery 3");
  assert.equal(fromBrief.status, "not_in_record");
  assert.match(fromBrief.note, /isn't word for word/);
  assert.equal(B.acceptCheck({ verdict: "not_in_record", page: "", quote: "", note: "Looked at the invoices." }, read, "Discovery 3").status, "not_in_record");
  assert.ok(claim);
});

test("claims of law: citation problems, nothing cited, and citations that check out", () => {
  const claim = { quote: "x", cites: ["Smith v. Jones, 123 Ga. 45"] };
  assert.equal(B.lawStatus(claim, [{ citation: "123 Ga. 45", status: "not_found", label: "Not found", blocking: true, writtenName: "Smith v. Jones" }]).status, "citation");
  assert.equal(B.lawStatus({ quote: "x", cites: [] }, []).status, "no_authority");
  assert.equal(B.lawStatus(claim, [{ citation: "123 Ga. 45", status: "found", label: "Found", blocking: false }]).status, "law_ok");
});

test("the response outline is built from what doesn't hold up", () => {
  const run = { ref: "Discovery 3", title: "Motion for Summary Judgment", claims: [
    { quote: "Plaintiff never paid the March invoice.", type: "fact", page: "Discovery 3, Pg 1", cites: ["Ex. 4"], status: "contradicted", checkedPage: "Exhibit 4, Pg 1", checkedQuote: "March 14: payment of $2,400", note: "" },
    { quote: "Summary judgment is proper.", type: "law", page: "Discovery 3, Pg 2", cites: [], status: "no_authority", note: "" },
    { quote: "The roof leaked.", type: "fact", page: "Discovery 3, Pg 2", cites: [], status: "supported", checkedPage: "Exhibit 2, Pg 1", checkedQuote: "leak", note: "" }
  ] };
  const text = B.outline(run);
  assert.match(text, /I\. Their facts the record contradicts/);
  assert.match(text, /Exhibit 4, Pg 1: "March 14: payment of \$2,400"/);
  assert.match(text, /II\. Their law with no authority cited/);
  assert.match(text, /III\. Points the record supports/);
  assert.equal(B.summary(run.claims), "1 supported, 1 contradicted by the record, 1 no authority cited");
});

test("a quote that runs onto the next page is found on the page it starts on", () => {
  const pages = [
    { label: "Brief, Pg 3", text: "Argument. Plaintiff never notified the landlord of the leak before" },
    { label: "Brief, Pg 4", text: "March 2026, so the claim fails." }
  ];
  assert.strictEqual(B.locate(pages, "Plaintiff never notified the landlord of the leak before March 2026"), "Brief, Pg 3");
  assert.strictEqual(B.locate(pages, "so the claim fails"), "Brief, Pg 4");
  assert.strictEqual(B.locate(pages, "The landlord fixed the leak in a day"), "");
});

test("a small model's verdict words ('Contradicted', 'Not in record') are read as meant", () => {
  const read = [{ label: "Exhibit 4, Pg 1", text: "Bank statement. March 14: payment of $2,400 to Acme Roofing, invoice 1042." }];
  assert.equal(B.acceptCheck({ verdict: "Contradicted", page: "Exhibit 4, Pg 1", quote: "March 14: payment of $2,400 to Acme Roofing", note: "" }, read, "Discovery 3").status, "contradicted");
  assert.equal(B.acceptCheck({ verdict: "Not in record", page: "", quote: "", note: "" }, read, "Discovery 3").status, "not_in_record");
});
