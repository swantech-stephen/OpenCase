const test = require("node:test");
const assert = require("node:assert");
const { PDFDocument } = require("pdf-lib");
const CourtForms = require("../modules/court-forms");
const CourtFormsPdf = require("../modules/court-forms-pdf");

const caseData = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Smith", county: "Fulton", caseNumber: "2099-CV-1", jurisdiction: "GA",
    courtType: "Superior", filingParty: "SELF", filerAddress: "12 Oak St\nAtlanta, GA 30303", filerPhone: "555-0100", filerEmail: "ann@example.com" }
});

test("field names map to case values; other parties' addresses and check boxes are left alone", () => {
  const g = CourtForms.guessKey;
  assert.equal(g("topmostSubform[0].Page1[0].CaseNumber[0]"), "caseNumber");
  assert.equal(g("Petitioner"), "plaintiff");
  assert.equal(g("Respondent Name"), "defendant");
  assert.equal(g("Defendant Address"), "");
  assert.equal(g("Attorney or Party Without Attorney Name"), "filerName");
  assert.equal(g({ name: "Text12", tooltip: "Telephone number" }), "filerPhone");
  assert.equal(g("Signature"), "");
  assert.equal(g("Date"), "date");
  assert.equal(g("Hearing date and time"), "");
});

test("plan fills from the case, keeps typed values, and leaves unknown fields blank", () => {
  const fields = [{ name: "Plaintiff", type: "text" }, { name: "Case No", type: "text" }, { name: "City", type: "text" }, { name: "Zip", type: "text" },
    { name: "Hearing time", type: "text" }, { name: "Agree", type: "checkbox" }, { name: "County", type: "dropdown", options: ["Cobb", "Fulton"] }];
  const rows = CourtForms.plan(fields, caseData(), { "Hearing time": "9:00 AM" }, { today: new Date(2099, 0, 5) });
  const by = Object.fromEntries(rows.map(r => [r.name, r]));
  assert.equal(by.Plaintiff.value, "Ann Lee");
  assert.equal(by["Case No"].value, "2099-CV-1");
  assert.equal(by.City.value, "Atlanta");
  assert.equal(by.Zip.value, "30303");
  assert.equal(by.County.value, "Fulton");
  assert.equal(by["Hearing time"].from, "saved");
  assert.equal(by.Agree.value, "");
  assert.deepEqual(CourtForms.unfilled(rows).map(r => r.name), []);
});

test("saved drafts keep only what differs from the case, and a changed link marks the form outdated", () => {
  const cd = caseData();
  const form = CourtForms.add(cd, { original: { id: "x", sha256: "aaa", name: "Summons.pdf" }, fields: [{ name: "Plaintiff", type: "text" }, { name: "Notes", type: "text" }], sourceUrl: "https://court.example/summons.pdf" });
  assert.equal(form.title, "Summons");
  CourtForms.saveValues(cd, form, { Plaintiff: "Ann Lee", Notes: "hi", Bogus: "x" });
  assert.deepEqual(form.values, { Notes: "hi" });
  assert.equal(CourtForms.find(cd, "summ"), form);
  CourtForms.recordCheck(form, { sha256: "aaa" });
  assert.equal(CourtForms.outdated(form), false);
  CourtForms.recordCheck(form, { sha256: "bbb" });
  assert.equal(CourtForms.outdated(form), true);
});

test("reads and fills a real fillable PDF", async () => {
  const d = await PDFDocument.create();
  const page = d.addPage();
  const f = d.getForm();
  f.createTextField("Plaintiff").addToPage(page, { x: 50, y: 700 });
  f.createCheckBox("Agree").addToPage(page, { x: 50, y: 650 });
  const dd = f.createDropdown("County"); dd.addOptions(["Cobb", "Fulton"]); dd.addToPage(page, { x: 50, y: 600 });
  const bytes = await d.save();
  const { fields } = await CourtFormsPdf.readFields(bytes);
  assert.deepEqual(fields.map(x => `${x.name}:${x.type}`), ["Plaintiff:text", "Agree:checkbox", "County:dropdown"]);
  const rows = CourtForms.plan(fields, caseData(), { Agree: true });
  const out = await CourtFormsPdf.fill(bytes, { ...CourtForms.valuesOf(rows), Missing: "x" });
  assert.deepEqual(out.skipped, ["Missing"]);
  const filled = (await PDFDocument.load(out.bytes)).getForm();
  assert.equal(filled.getTextField("Plaintiff").getText(), "Ann Lee");
  assert.equal(filled.getCheckBox("Agree").isChecked(), true);
  assert.deepEqual(filled.getDropdown("County").getSelected(), ["Fulton"]);
  const flat = await CourtFormsPdf.fill(bytes, { Plaintiff: "Ann Lee" }, { flatten: true });
  assert.equal((await PDFDocument.load(flat.bytes)).getForm().getFields().length, 0);
});

test("the other side's name and a party's lawyer aren't filled with yours; city-state-ZIP fields get all three", () => {
  assert.strictEqual(CourtForms.guessKey("Opposing party name"), "opposingName");
  assert.strictEqual(CourtForms.guessKey("Other Party"), "opposingName");
  assert.strictEqual(CourtForms.guessKey("Plaintiff's Attorney"), "");
  assert.strictEqual(CourtForms.guessKey("Plaintiff Name"), "plaintiff");
  assert.strictEqual(CourtForms.guessKey("City State Zip"), "filerCityStateZip");
  assert.strictEqual(CourtForms.guessKey("City"), "filerCity");
});

test("addresses on one line or with the state spelled out are split", () => {
  const want = { street: "123 Main St", city: "Atlanta", state: "GA", zip: "30303" };
  assert.deepStrictEqual(CourtForms.splitAddress("123 Main St\nAtlanta, GA 30303"), want);
  assert.deepStrictEqual(CourtForms.splitAddress("123 Main St, Atlanta, GA 30303"), want);
  assert.deepStrictEqual(CourtForms.splitAddress("123 Main St\nAtlanta, Georgia 30303"), want);
  assert.deepStrictEqual(CourtForms.splitAddress("Apt 4, 12 Oak Rd, New York, New York 10001"), { street: "Apt 4, 12 Oak Rd", city: "New York", state: "NY", zip: "10001" });
  assert.deepStrictEqual(CourtForms.splitAddress("PO Box 5"), { street: "PO Box 5", city: "", state: "", zip: "" });
});

test("addresses split when the state has no comma before it, a city has two words, or the state is spelled out", () => {
  assert.deepStrictEqual(CourtForms.splitAddress("12 Oak Rd\nPeachtree City GA 30269"), { street: "12 Oak Rd", city: "Peachtree City", state: "GA", zip: "30269" });
  assert.deepStrictEqual(CourtForms.splitAddress("1 A St, Kansas City, MO 64101"), { street: "1 A St", city: "Kansas City", state: "MO", zip: "64101" });
  assert.deepStrictEqual(CourtForms.splitAddress("9 B Ave\nCharleston, West Virginia 25301"), { street: "9 B Ave", city: "Charleston", state: "WV", zip: "25301" });
});

test("the court's own address, phone and date boxes are left for the person, not filled with the filer's", () => {
  ["Court Address", "Court Phone", "Clerk Phone", "Court Date", "CourtStreet"].forEach(name => assert.strictEqual(CourtForms.guessKey(name), "", name));
  assert.strictEqual(CourtForms.guessKey("Court Name"), "court");
});

test("a defendant's own name fills the form whatever case the role is stored in", () => {
  const values = CourtForms.caseValues({ partyRole: "defendant", caseInfo: { plaintiff: "Ann Lee", defendant: "Bo Diaz", filingParty: "SELF" } });
  assert.strictEqual(values.filerName, "Bo Diaz");
  assert.strictEqual(values.opposingName, "Ann Lee");
});

test("a form downloaded on a US evening is recorded on that day, not UTC's next one", () => {
  const { execFileSync } = require("node:child_process");
  const script = `const RealDate = Date; const fixed = new RealDate(2026, 0, 9, 21, 30).getTime();
    global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
    const C = require("./modules/court-forms"); const cd = {};
    process.stdout.write(C.add(cd, { title: "Form", original: { id: "o1" } }).downloadedAt);`;
  const out = execFileSync(process.execPath, ["-e", script], { cwd: require("node:path").join(__dirname, ".."), env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.strictEqual(out, "2026-01-09");
});
