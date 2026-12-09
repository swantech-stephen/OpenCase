// OCR pages (#115): which pages need OCR, storing its text marked as OCR, and the reader's note
const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/ocr-pages");

const IMG = "data:image/jpeg;base64,AAAA";
const caseWith = pages => ({ documents: [{ id: "Exhibit 1", tags: ["evidence"], pages }], clerkDocs: [{ id: "Filing 1", pages: [{ imageBase64: IMG, rawText: "" }] }] });

test("pages with an image and no text, not tried yet, need OCR", () => {
  const c = caseWith([{ imageBase64: IMG, rawText: "" }, { imageBase64: IMG, rawText: "A full page of real text from the PDF layer." }, { rawText: "" }, { imageBase64: IMG, rawText: "", ocr: { confidence: 0, words: 0 } }]);
  assert.deepStrictEqual(O.pending(c).map(x => [x.label, x.pages]), [["Exhibit 1", [0]], ["Filing 1", [0]]]);
  assert.deepStrictEqual(O.pending(c, c.documents[0]).map(x => x.pages), [[0]]);
  assert.deepStrictEqual(O.summary(c), { read: 0, low: 0, pending: 2 });
});

test("OCR text is stored, tidied and marked; low confidence is flagged", () => {
  const page = { imageBase64: IMG, rawText: "" };
  O.apply(page, "| INTERROGATORY NO. 3:   \n\n\n\nState your address.  \r\n", 91.6, "t");
  assert.strictEqual(page.rawText, "INTERROGATORY NO. 3:\n\nState your address.");
  assert.deepStrictEqual(page.ocr, { confidence: 92, words: 6, at: "t" });
  assert.strictEqual(O.note(page), "(read by OCR, 92% confidence)");
  assert.ok(!O.needsOcr(page));

  const blurry = { imageBase64: IMG, rawText: "" };
  O.apply(blurry, "Th3 w0lf", 41);
  assert.ok(O.unreliable(blurry));
  assert.match(O.note(blurry), /low confidence 41%/);
  // Some existing text is kept when OCR finds less
  const partial = { imageBase64: IMG, rawText: "Page 4 of 9" };
  O.apply(partial, "4", 80);
  assert.strictEqual(partial.rawText, "Page 4 of 9");
  assert.strictEqual(O.note({ rawText: "x" }), "");
});
