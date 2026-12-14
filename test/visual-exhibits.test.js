const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/visual-exhibits");

const caseData = {
  caseInfo: { plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC" },
  timeline: [
    { date: "May 3, 2025", event: "Roof leaked again. #[Exhibit 2, Pg 1]" },
    { date: "Jan 4, 2025", event: "Contract signed. #[Exhibit 1, Pg 1]" },
    { date: "", event: "No date or source." }
  ],
  exhibits: [
    { id: "Exhibit 1", description: "Contract", pages: [{ imageBase64: "data:image/jpeg;base64,AAAA", rawText: "contract text", pageLabel: "1" }] },
    { id: "Exhibit 2", description: "Photo", pages: [{ rawText: "photo text", pageLabel: "1" }] }
  ]
};

test("slides: a title slide, chosen events in date order with their cited page, then comparisons", () => {
  const s = V.slides(caseData, { facts: [0, 1, 2], comparisons: [["Exhibit 1, Pg 1", "Exhibit 2, Pg 1"], ["Exhibit 9", "Exhibit 1"]] });
  assert.deepStrictEqual(s.map(x => x.type), ["title", "fact", "fact", "fact", "compare"]);
  assert.strictEqual(s[0].title, "Jane Roe v. Acme Roofing, LLC");
  assert.strictEqual(s[1].date, "Jan 4, 2025");
  assert.strictEqual(s[1].text, "Contract signed.");
  assert.strictEqual(s[1].page.label, "Exhibit 1, Pg 1");
  assert.ok(s[1].page.image.startsWith("data:image/"));
  assert.strictEqual(s[2].page.image, "");
  assert.strictEqual(s[3].page, null);
  assert.deepStrictEqual(s[1].dates, ["Jan 4, 2025", "May 3, 2025", ""]);
  assert.strictEqual(s[4].right.text, "photo text");
});

test("wrap keeps lines within the width", () => {
  const lines = V.wrap("one two three four five six seven", 10);
  assert.ok(lines.every(l => l.length <= 10));
  assert.strictEqual(lines.join(" "), "one two three four five six seven");
});

test("imagesPdf: one page per JPEG, a valid xref table", () => {
  const jpeg = { bytes: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 1280, height: 720 };
  const pdf = Buffer.from(V.imagesPdf([jpeg, jpeg]));
  const text = pdf.toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /\/Count 2/);
  assert.strictEqual((text.match(/\/Subtype \/Image/g) || []).length, 2);
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.ok(text.slice(xref).startsWith("xref"));
  const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => Number(m[1]));
  offsets.forEach((o, k) => assert.ok(text.slice(o).startsWith(`${k + 1} 0 obj`)));
});
