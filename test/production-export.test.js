const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../modules/production-export");

const caseData = () => ({
  partyRole: "PLAINTIFF",
  batesConfig: { prefix: "PLTF-", startNumber: 1, digits: 6 },
  documents: [
    { id: "Exhibit 1", tags: ["evidence", "produce"], sourceFile: "lease.pdf (Pg 1)", description: "The lease, signed", pages: [{ rawText: "a" }, { rawText: "b" }] },
    { id: "Exhibit 2", tags: ["evidence"], sourceFile: "notes.txt", pages: [{ rawText: "notes" }] },
    { id: "Answer", tags: ["answer"], pages: [{ rawText: "answer" }] }
  ]
});

test("plan numbers the evidence in Bates order and names files to sort that way", () => {
  const all = P.plan(caseData());
  assert.deepEqual(all.map(e => [e.label, e.batesStart, e.batesEnd, e.fileName]), [
    ["Exhibit 1", "PLTF-000001", "PLTF-000002", "PLTF-000001-000002 Exhibit 1 - lease.pdf"],
    ["Exhibit 2", "PLTF-000003", "PLTF-000003", "PLTF-000003 Exhibit 2 - notes.pdf"]
  ]);
  assert.deepEqual(P.plan(caseData(), ["Exhibit 2"]).map(e => e.pageBates), [["PLTF-000003"]]);
  const csv = P.indexCsv(all).split("\r\n");
  assert.equal(csv[1], "PLTF-000001,PLTF-000002,Exhibit 1,,,2,Bates-stamped PDF (rebuilt from pages),PLTF-000001-000002 Exhibit 1 - lease.pdf,lease.pdf,,\"The lease, signed\",produce");
});

test("originals keep their own extension and are listed in the index with their hash", () => {
  const data = caseData();
  const lease = { id: "o1", name: "Lease.DOCX", sha256: "ab".repeat(32) };
  data.documents[0].pages.forEach(p => { p.original = lease; });
  data.documents[1].pages[0].original = { id: "o2", name: "notes.txt" };
  data.documents[1].pages.push({ rawText: "more", original: { id: "o3", name: "more notes.txt" } });
  const [first, second] = P.plan(data);
  assert.deepEqual(first.originals.map(o => o.id), ["o1"]);
  assert.equal(P.originalNameFor(first, lease), "PLTF-000001-000002 Exhibit 1 - lease.docx");
  assert.deepEqual(second.originals.map((o, i) => P.originalNameFor(second, o, i)), [
    "PLTF-000003-000004 Exhibit 2 - notes (1 of 2).txt",
    "PLTF-000003-000004 Exhibit 2 - notes (2 of 2) - more notes.txt"
  ]);
  first.produced = [{ file: "a.docx", as: "original" }];
  const row = P.indexCsv([first]).split("\r\n")[1];
  assert.match(row, /,original,a\.docx,Lease\.DOCX,abab/);
});

test("wrap keeps line breaks and cuts long words", () => {
  assert.deepEqual(P.wrap("one two three\nfour", 8), ["one two", "three", "four"]);
  assert.deepEqual(P.wrap("abcdefghij", 4), ["abcd", "efgh", "ij"]);
});

test("buildPdf writes a PDF that a PDF reader opens, with the stamp on each page", { skip: !fs.existsSync("/usr/bin/pdftotext") }, () => {
  const jpeg = new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures/exif-sample.jpg")));
  const size = P.jpegSize(jpeg);
  assert.ok(size && size.width > 0);
  const long = Array.from({ length: 80 }, (_, i) => `Line ${i + 1} — “quoted”`).join("\n");
  const pdf = P.buildPdf([{ jpeg, ...size, stamp: "PLTF-000001" }, { text: long, stamp: "PLTF-000002" }]);
  const file = path.join(require("node:os").tmpdir(), `prod-${process.pid}.pdf`);
  fs.writeFileSync(file, pdf);
  const { execFileSync } = require("node:child_process");
  assert.match(execFileSync("pdfinfo", [file]).toString(), /Pages:\s+3/);
  const text = execFileSync("pdftotext", ["-layout", file, "-"]).toString();
  assert.match(text, /PLTF-000001/);
  assert.match(text, /Line 80 - "quoted"/);
  assert.match(text, /PLTF-000002 \(cont\.\)/);
  fs.unlinkSync(file);
});

test("their requests for production: links to exhibits, folders, response text and the by-request index", () => {
  const data = caseData();
  data.documentRequests = [
    { id: "r0", text: "Our own request", servedBy: "PLAINTIFF" },
    { id: "r1", text: "Produce any and all invoices for landscaping work at the property in 2026, including drafts.", servedBy: "DEFENDANT", response: "" },
    { id: "r2", text: "Produce all photographs of the lawn.", servedBy: "DEFENDANT", response: "" }
  ];
  const all = P.plan(data);
  const [k1, k2] = all.map(e => P.keyOf(e.ex));
  assert.equal(P.keyOf(all[0].ex), k1, "the key is kept");
  assert.deepEqual(P.requests(data).map(r => [r.number, r.index, r.exhibits]), [[1, 1, []], [2, 2, []]]);

  P.setResponsive(data, 1, [k1, k2, k1]);
  assert.deepEqual(data.documentRequests[1].producedExhibits, [k1, k2]);
  P.setResponsive(data, 2, []);
  assert.equal("producedExhibits" in data.documentRequests[2], false);

  assert.equal(P.folderFor(1, data.documentRequests[1].text, 12), "RFP 01 - Invoices for landscaping work at the property");
  assert.equal(P.folderFor(2, "Copies of a/b", 2), "RFP 2 - Copies of a_b");
  assert.equal(P.responseFor(all), "Responsive documents are produced as PLTF-000001 through PLTF-000002 (Exhibit 1) and PLTF-000003 (Exhibit 2).");
  assert.equal(P.responseFor([]), "");

  const csv = P.requestsCsv(P.requests(data), key => all.find(e => e.ex.uid === key)).split("\r\n");
  assert.equal(csv[1], "RFP 1,\"Produce any and all invoices for landscaping work at the property in 2026, including drafts.\",RFP 1 - Invoices for landscaping work at the property,Exhibit 1; Exhibit 2,PLTF-000001 through PLTF-000002 (Exhibit 1) and PLTF-000003 (Exhibit 2)");
  assert.equal(csv[2], "RFP 2,Produce all photographs of the lawn.,,None,");
});

test("privilege: withheld exhibits get a log entry, a slip sheet and their own sentence in the response", () => {
  const data = caseData();
  const all = P.plan(data);
  const [lease, notes] = all;
  lease.ex.metadata = [{ fields: { author: "Dana Smith", created: "2026-03-04T10:00:00" } }];
  assert.deepEqual(P.privilegeDefaults(lease.ex), { date: "2026-03-04", author: "Dana Smith", recipients: "", docType: "PDF document" });

  assert.equal(P.privilegeOf(notes.ex), null);
  P.setPrivilege(notes.ex, { basis: "Work product", description: "Notes  prepared for   counsel", author: "Plaintiff", date: "2026-04-01", docType: "Notes" });
  assert.equal(P.privilegeOf(notes.ex).description, "Notes prepared for counsel");
  notes.requests = [2];

  const log = P.privilegeLogCsv(all).split("\r\n");
  assert.equal(log[0], "Entry,Bates range,Date,Document type,Author,Recipients,Description,Privilege asserted,Responsive to,Withheld or redacted");
  assert.equal(log[1], "1,PLTF-000003,2026-04-01,Notes,Plaintiff,,Notes prepared for counsel,Work product,RFP 2,Withheld");
  assert.equal(log.length, 3);

  assert.match(P.slipSheetText(notes, 1), /DOCUMENT WITHHELD[\s\S]*Exhibit 2, PLTF-000003 \(1 page\)[\s\S]*Work product[\s\S]*entry 1\./);
  assert.equal(P.responseFor([lease, notes]), "Responsive documents are produced as PLTF-000001 through PLTF-000002 (Exhibit 1). Other responsive documents, PLTF-000003 (Exhibit 2), are withheld as privileged and described in the accompanying privilege log.");
  assert.equal(P.responseFor([notes]), "Responsive documents, PLTF-000003 (Exhibit 2), are withheld as privileged and described in the accompanying privilege log.");

  P.setPrivilege(notes.ex, null);
  assert.equal(P.privilegeOf(notes.ex), null);
});

test("a confidentiality designation is stamped, named and indexed (#118)", () => {
  const ex = { id: "Exhibit 1", pages: [{ sourceFile: "lease.pdf" }] };
  assert.equal(P.setConfidentiality(ex, "aeo"), "aeo");
  assert.equal(P.stampFor(ex, "PLTF-000001"), "CONFIDENTIAL - ATTORNEYS' EYES ONLY   PLTF-000001");
  assert.equal(P.fileNameFor("Exhibit 1", { batesStart: "PLTF-000001", batesEnd: "PLTF-000001" }, ex), "PLTF-000001 Exhibit 1 - lease - AEO.pdf");
  assert.equal(P.setConfidentiality(ex, ""), "");
  assert.equal(ex.production, undefined);
  assert.equal(P.stampFor(ex, "PLTF-000001"), "PLTF-000001");
});

test("an original PDF's pages get the stamps of the exhibit pages taken from them, by their page in the file", () => {
  const ex = { id: "Exhibit 1", pages: [] };
  const entry = {
    ex,
    pageBates: ["P-1", "P-2", "P-3"],
    pages: [
      { original: { id: "a" }, sourceFile: "scan.pdf (Pg 2)" },
      { original: { id: "b" }, sourceFile: "photo.jpg" },
      { original: { id: "a" }, sourceFile: "scan.pdf (Pg 3)" }
    ]
  };
  assert.deepEqual(P.originalPageStamps(entry, { id: "a" }), ["", "P-1", "P-3"]);
  assert.deepEqual(P.originalPageStamps(entry, { id: "b" }), ["P-2"]);
  // Without a page number in the source, the file's pages are taken in order
  const plain = { ex, pageBates: ["P-1", "P-2"], pages: [{ original: { id: "c" } }, { original: { id: "c" } }] };
  P.setConfidentiality(ex, "confidential");
  assert.deepEqual(P.originalPageStamps(plain, { id: "c" }), ["CONFIDENTIAL   P-1", "CONFIDENTIAL   P-2"]);
});

test("redacted exhibits: pages with redaction boxes, a privilege log row with their Bates numbers, and the response says so", () => {
  const ex = { id: "Exhibit 2", uid: "ex-2", sourceFile: "letter.pdf", pages: [{ rawText: "public" }, { rawText: "secret", annotations: [{ id: "a", type: "redact", x: 0.1, y: 0.1, w: 0.5, h: 0.1 }, { id: "b", type: "highlight", x: 0, y: 0, w: 0.2, h: 0.2 }] }] };
  assert.deepStrictEqual(P.redactedPages(ex), [1]);
  assert.strictEqual(P.redactionsOf(ex.pages[1]).length, 1);
  assert.deepStrictEqual(P.redactionOf(ex), { basis: "Attorney-client privilege", description: "", pages: [2] });
  P.setRedaction(ex, { basis: "Work product", description: "  Counsel's   notes on the margin " });
  assert.strictEqual(P.redactionLabel(ex), "REDACTED - Work product");
  const entry = { ex, label: "Exhibit 2", pages: ex.pages, batesStart: "PLTF-000002", batesEnd: "PLTF-000003", pageBates: ["PLTF-000002", "PLTF-000003"], requests: [1] };
  assert.ok(P.needsPrivilegeLog([entry]));
  assert.strictEqual(P.privilegeLogCsv([entry]).split("\r\n")[1], "1,PLTF-000003,,PDF document,,,Counsel's notes on the margin,Work product,RFP 1,Redacted (page 2 of PLTF-000002 - PLTF-000003)");
  assert.match(P.responseFor([entry]), /Exhibit 2 is produced with redactions for privilege/);
  assert.match(P.indexCsv([{ ...entry, produced: [{ file: "x.pdf", as: "redacted" }] }]), /redactions burned in \(PLTF-000003\)/);
  // Withheld whole wins over redacted
  P.setPrivilege(ex, { basis: "Work product" });
  assert.strictEqual(P.redactionOf(ex), null);
});

test("suggested exhibits wait for the user: accepted ones become links, rejected ones aren't suggested again", () => {
  const data = caseData();
  data.documentRequests = [
    { text: "All leases.", servedBy: "DEFENDANT" },
    { text: "All notes.", servedBy: "DEFENDANT" }
  ];
  const [k1, k2] = P.plan(data).map(e => P.keyOf(e.ex));
  const out = P.suggestExhibits(data, 1, [{ key: k1, reason: "The signed lease" }, { key: k2, reason: "Mentions the lease" }]);
  assert.deepEqual(out.added, [k1, k2]);
  assert.deepEqual(P.requests(data)[0].exhibits, [], "suggestions aren't links");
  assert.deepEqual(P.requests(data)[0].suggestions.map(s => s.reason), ["The signed lease", "Mentions the lease"]);
  assert.equal(P.suggestExhibits(data, 9, [{ key: k1 }]).error, "RFP 9 not found: their requests for production are numbered 1 to 2.");

  assert.deepEqual(P.decideSuggestions(data, 0, { accept: [k1], reject: [k2] }), { accepted: [k1], rejected: [k2] });
  assert.deepEqual(P.requests(data)[0].exhibits, [k1]);
  assert.deepEqual(P.requests(data)[0].suggestions, []);
  const again = P.suggestExhibits(data, 1, [{ key: k1, reason: "x" }, { key: k2, reason: "y" }]);
  assert.deepEqual(again.added, []);
  assert.deepEqual(again.skipped.map(s => s.why), ["already linked", "the user rejected it for this request"]);

  P.suggestExhibits(data, 2, [{ key: k2, reason: "The notes" }]);
  P.decideSuggestions(data, 1, { accept: "all" });
  assert.deepEqual(P.requests(data)[1].exhibits, [k2]);
  assert.equal("suggestedExhibits" in data.documentRequests[1], false);
});

test("a request can be answered by some pages of an exhibit", () => {
  const data = caseData();
  data.documents[0].pages = [1, 2, 3, 4, 5].map(n => ({ rawText: `message ${n}` }));
  data.documentRequests = [{ id: "r1", text: "Produce all texts about the rent.", servedBy: "DEFENDANT" }];
  const all = P.plan(data);
  const k1 = P.keyOf(all[0].ex);
  assert.deepEqual(P.cleanPages(["2", "4-5", 9, "x"], 5), [2, 4, 5]);
  assert.equal(P.pagesText([5, 2, 3, 3]), "2–3, 5");

  // Suggested with pages; accepting keeps them
  P.suggestExhibits(data, 1, [{ key: k1, reason: "The texts about March rent", pages: [2, 3, 5] }]);
  assert.deepEqual(P.requests(data)[0].suggestions, [{ key: k1, reason: "The texts about March rent", pages: [2, 3, 5] }]);
  P.decideSuggestions(data, 0, { accept: "all" });
  const r = P.requests(data)[0];
  assert.deepEqual([r.exhibits, r.pages], [[k1], { [k1]: [2, 3, 5] }]);

  // The part has its own Bates numbers, label and file name, and no original (it can't be split)
  const part = P.partOf(all[0], r.pages[k1]);
  assert.deepEqual([part.label, part.batesStart, part.batesEnd, part.fileName, part.originals.length, part.pages.map(p => p.rawText)],
    ["Exhibit 1, Pg 2–3, 5", "PLTF-000002", "PLTF-000005", "PLTF-000002-000005 Exhibit 1 Pg 2-3, 5 - lease.pdf", 0, ["message 2", "message 3", "message 5"]]);
  assert.equal(P.responseFor([part]), "Responsive documents are produced as PLTF-000002 through PLTF-000003, PLTF-000005 (Exhibit 1, Pg 2–3, 5).");
  assert.equal(P.partOf(all[0], [1, 2, 3, 4, 5]), all[0]);   // every page is the whole exhibit
  assert.equal(P.partOf(all[0], []), all[0]);

  // Back to the whole exhibit, and pages go when the link does
  P.linkExhibits(data, 1, [], { pages: { [k1]: [] } });
  assert.deepEqual(P.requests(data)[0].pages, {});
  P.linkExhibits(data, 1, [], { pages: { [k1]: [4] } });
  P.linkExhibits(data, 1, [], { remove: [k1] });
  assert.equal(data.documentRequests[0].producedPages, undefined);
});
