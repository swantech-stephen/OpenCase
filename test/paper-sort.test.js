// Start with your papers (#1370): sorting a pile of documents by their words, and the dates ahead found on them
const test = require("node:test");
const assert = require("node:assert");
const PaperSort = require("../modules/paper-sort");
const DemoCases = require("../modules/demo-cases");

const doc = (id, text, file = "scan.pdf", extra = {}) => ({ id, uid: `u-${id}`, description: id, pages: [{ sourceFile: file, rawText: text }], ...extra });
const today = "2026-03-01";

test("datesIn reads the ways a date is written, in order, and drops dates that don't exist", () => {
  const found = PaperSort.datesIn("Issued March 3, 2026. Paid 2026-04-09, then again on 5/6/26 and Sept. 30, 2026. Not 2/31/2026 or 13/1/2026.");
  assert.deepStrictEqual(found.map(f => f.date), ["2026-03-03", "2026-04-09", "2026-05-06"]);
  assert.deepStrictEqual(PaperSort.datesIn("Due Sep 30, 2026 and Dec. 1st, 2026").map(f => f.date), ["2026-09-30", "2026-12-01"]);
  assert.deepStrictEqual(PaperSort.datesIn(null), []);
});

test("upcoming keeps only dates ahead that read like something due, once each", () => {
  const text = "Permit no. 4471 issued January 5, 2026. This permit expires on June 30, 2026. Renew by June 30, 2026. The office opened on July 4, 2027 for a picnic. Payment of $40 is due 4/15/2026.";
  const up = PaperSort.upcoming(text, today);
  assert.deepStrictEqual(up.map(u => u.date), ["2026-06-30", "2026-04-15"]);
  assert.match(up[0].why, /expires on June 30, 2026/);
  assert.ok(up.every(u => u.why.length <= 110));
  assert.deepStrictEqual(PaperSort.upcoming("This permit expired on June 30, 2025.", today), []);
});

test("sortOne tells the kinds apart", () => {
  const kind = (text, file) => PaperSort.sortOne(doc("x", text, file), today).group;
  assert.strictEqual(kind("INVOICE 0612. Bill to: Hamelin Town Council. Amount due $1,000.00 on receipt."), "invoice");
  assert.strictEqual(kind("Feed & Seed Co. Receipt. 3 bags layer feed. Total $58.20. Paid by card. Thank you for your purchase."), "receipt");
  assert.strictEqual(kind("Farm policy. The insured is covered for the premium shown. Insurance company of the valley, coverage begins soon."), "insurance");
  assert.strictEqual(kind("This agreement is made between the parties. Each agrees to the term below and has signed it here."), "contract");
  assert.strictEqual(kind("Certificate of registration, number 2231, issued to the holder and valid for one year from issue."), "permit");
  assert.strictEqual(kind("Dear Mr. Burgess, I am writing about the rats. Please write back soon. Sincerely, the Piper."), "letter");
  assert.strictEqual(kind("A handwritten list of things that happened on the bridge that day, nothing more to it."), "other");
  assert.strictEqual(kind("", "IMG_2041.jpg"), "photo");
  assert.strictEqual(kind("A photo of an invoice pinned to a door, as the AI described it.", "door.png"), "photo");
  assert.strictEqual(kind("", "scan.pdf"), "other");
});

test("a paper a reader is made for is offered that reader, and a court paper goes with court papers", () => {
  const stub = PaperSort.sortOne(doc("s", "Earnings statement. Pay period ending 03/14/2026. Gross pay 1,200.00. Net pay 980.12. Federal income tax withheld. YTD totals."), today);
  assert.strictEqual(stub.group, "reader");
  assert.strictEqual(stub.reader.kind, "paystub");
  assert.strictEqual(stub.reader.read, "readPayStub");
  const filing = PaperSort.sortOne(doc("c", "IN THE SUPERIOR COURT OF FULTON COUNTY. Plaintiff v. Defendant. Civil Action No. 26-1. COMES NOW the plaintiff and respectfully moves. Invoice attached."), today);
  assert.strictEqual(filing.group, "court");
  assert.strictEqual(filing.reader, null);
  // One a reader has already read is sorted as a plain paper
  const done = PaperSort.sortOne(doc("s", "Earnings statement. Pay period ending 03/14/2026. Gross pay 1,200.00. Net pay 980.12. Federal income tax withheld.", "scan.pdf", { readerDone: "paystub" }), today);
  assert.strictEqual(done.reader, null);
});

test("sort groups the documents, newest first, counts court papers and dates, and can take just a batch", () => {
  const docs = [
    doc("Exhibit 1", "Receipt. Total $12.00. Paid by cash on January 2, 2026."),
    doc("Exhibit 2", "Receipt. Total $40.00. Paid by card on February 9, 2026."),
    doc("Exhibit 3", "Certificate of registration number 9. Valid until August 1, 2026."),
    null,
    doc("Exhibit 5", "IN THE STATE COURT OF COBB COUNTY. Plaintiff v. Defendant. Civil Action No. 26-2. Hearing on April 2, 2026.")
  ];
  const out = PaperSort.sort(docs, { today });
  assert.strictEqual(out.total, 4);
  assert.strictEqual(out.court, 1);
  assert.strictEqual(out.dates, 2);
  assert.deepStrictEqual(out.groups.map(g => g.kind), ["court", "receipt", "permit"]);
  assert.deepStrictEqual(out.groups[1].items.map(i => i.id), ["Exhibit 2", "Exhibit 1"]);
  assert.strictEqual(out.groups[2].items[0].index, 2);
  const batch = PaperSort.sort(docs, { today, only: [2, 4] });
  assert.strictEqual(batch.total, 2);
  assert.deepStrictEqual(PaperSort.sort(null), { total: 0, groups: [], court: 0, dates: 0 });
});

test("renewalFor makes a date the renewals list takes, tied to its document", () => {
  const out = PaperSort.sort([doc("Exhibit 1", "Certificate of registration number 9. Valid until August 1, 2026.")], { today });
  const item = out.groups[0].items[0];
  const r = PaperSort.renewalFor(item, item.upcoming[0]);
  assert.strictEqual(r.due, "2026-08-01");
  assert.strictEqual(r.kind, "permit");
  assert.strictEqual(r.exhibitUid, "u-Exhibit 1");
  assert.match(r.notes, /Check the date against the paper/);
  const Renewals = require("../modules/renewals");
  const c = {};
  assert.ok(!Renewals.add(c, r).error);
  assert.strictEqual(Renewals.list(c)[0].due, "2026-08-01");
});

test("every demo case sorts without a document left out", () => {
  for (const [key, demo] of Object.entries(DemoCases.DEMO_CASES)) {
    const data = DemoCases.fresh(demo.data);
    const out = PaperSort.sort(data.exhibits);
    assert.strictEqual(out.groups.reduce((n, g) => n + g.items.length, 0), data.exhibits.length, key);
    assert.ok(out.groups.every(g => PaperSort.GROUPS.some(x => x.kind === g.kind)), key);
  }
});

test("naming with the AI keeps only what the page bears out", () => {
  const page = "Feed & Seed Co. Receipt. March 3, 2026. 3 bags layer feed. Total $1,058.20. Paid by card.";
  assert.deepStrictEqual(PaperSort.fromModel({ title: " Feed & Seed Co. receipt for layer feed. ", date: "2026-03-03", payee: "feed & seed co", amount: "$1,058.20", kind: "receipt" }, page),
    { title: "Feed & Seed Co. receipt for layer feed", date: "2026-03-03", payee: "feed & seed co", amount: 105820, kind: "receipt" });
  // A date, a payee or an amount that isn't on the page is dropped, and with no amount there is no money line
  assert.deepStrictEqual(PaperSort.fromModel({ title: "A receipt", date: "2026-03-04", payee: "Acme Hardware", amount: "99.00", kind: "invoice" }, page), { title: "A receipt", date: "", payee: "", amount: 0, kind: "none" });
  assert.strictEqual(PaperSort.fromModel({ title: "Rent", amount: "900", kind: "payment" }, "Rent of $900 is due.").amount, 90000);
  assert.strictEqual(PaperSort.fromModel({ title: "Rent", amount: "90", kind: "payment" }, "Rent of $900 is due.").amount, 0);
  assert.deepStrictEqual(PaperSort.fromModel(null, page), { title: "", date: "", payee: "", amount: 0, kind: "none" });
  assert.strictEqual(PaperSort.fromModel({ title: "x".repeat(200) }, page).title.length, 90);
  const msgs = PaperSort.nameMessages("y".repeat(9000));
  assert.strictEqual(msgs.length, 2);
  assert.strictEqual(msgs[1].content.length, 6000);
  assert.strictEqual(PaperSort.NAME_SCHEMA.json_schema.name, "paper_name");
});

test("paymentFor offers a money line only when the paper shows money", () => {
  const item = { id: "Exhibit 2", title: "feed-receipt.txt", date: "2026-03-01" };
  assert.deepStrictEqual(PaperSort.paymentFor(item, { title: "Feed receipt", date: "2026-03-03", payee: "Feed & Seed Co", amount: 5820, kind: "receipt" }),
    { date: "2026-03-03", description: "Feed & Seed Co: Feed receipt", amount: 5820, kind: "receipt", cite: "Exhibit 2, Pg 1", source: "you" });
  assert.strictEqual(PaperSort.paymentFor(item, { title: "A letter", date: "", payee: "", amount: 0, kind: "none" }), null);
  assert.strictEqual(PaperSort.paymentFor(item, { title: "Feed", date: "", payee: "", amount: 5820, kind: "receipt" }).date, "2026-03-01");
  assert.strictEqual(PaperSort.paymentFor(item, null), null);
});
