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
  assert.equal(csv[1], "PLTF-000001,PLTF-000002,Exhibit 1,2,PLTF-000001-000002 Exhibit 1 - lease.pdf,lease.pdf,\"The lease, signed\",produce");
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
