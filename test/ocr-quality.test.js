const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../modules/ocr-quality");

const IMG = "data:image/png;base64,AAAA";
const GOOD = "Plaintiff Avery Stone states that on March 3, 2025 the Defendant changed the lock on unit 14 without notice. " +
  "The lease required thirty days written notice before any lockout, and no notice was given to the Plaintiff at any time. " +
  "Plaintiff asks the court to award damages for the property that was lost and for the cost of storage elsewhere.";
const GARBLED = "Pl@int1ff Av3ry St0ne st@tes tht 0n M@rch 3, 2O25 th3 D3f3nd@nt chngd th3 l0ck 0n un1t l4 wthout n0tice. " +
  "Th3 l3@se rqrd thrty dys wrttn n0tce bfr @ny l0ck0ut, @nd n0 n0tce w@s gvn t0 th3 Pl@int1ff @t @ny tme ~~ ¦¦ ®® ¤¤.";

test("real text scores high, garbled OCR scores low with reasons", () => {
  const good = Q.score(GOOD, { image: true });
  assert.ok(good.score >= 90, `good ${good.score}`);
  assert.deepEqual(good.reasons, []);
  const bad = Q.score(GARBLED, { image: true });
  assert.ok(bad.score < Q.POOR, `bad ${bad.score}`);
  assert.ok(bad.reasons.length >= 2);
  assert.equal(Q.score("", { image: true }).score, 0);
  assert.equal(Q.score("", {}).score, 100, "no image and no text isn't an OCR problem");
  assert.ok(Q.score("Exhibit 4", { image: true }).reasons.some(r => /little text/.test(r)));
  assert.equal(Q.score("Exhibit 4").score, 100, "a short page of real text without an image is fine");
});

test("poor pages are found under each document, worst first, with OCR confidence counted", () => {
  const data = { exhibits: [
    { id: "Exhibit 1", pages: [{ rawText: GOOD, imageBase64: IMG }, { rawText: GARBLED, imageBase64: IMG }] },
    { id: "Exhibit 2", pages: [{ rawText: GOOD, imageBase64: IMG, ocr: { confidence: 41, words: 60 } }, { rawText: GARBLED }] }
  ] };
  const poor = Q.poorPages(data);
  assert.deepEqual(poor.map(p => `${p.label} p${p.page}`).sort(), ["Exhibit 1 p2", "Exhibit 2 p1"]);
  const conf = poor.find(p => p.label === "Exhibit 2");
  assert.equal(conf.score, 41);
  assert.ok(conf.reasons.some(r => /41% sure/.test(r)));
  assert.ok(poor[0].score <= poor[1].score);
});

test("a re-reading waits as a suggestion; accepting keeps the first text for undo; the image is untouched", () => {
  const page = { rawText: GARBLED, imageBase64: IMG, sha256: "abc", ocr: { confidence: 40, words: 30 } };
  const msgs = Q.buildMessages(page);
  assert.equal(msgs[0].content[1].image_url.url, IMG);
  assert.match(msgs[0].content[0].text, /exactly as written/);
  assert.equal(Q.suggest(page, "   "), null);
  const s = Q.suggest(page, GOOD, { model: "qwen-vl", at: "2026-12-17T00:00:00.000Z" });
  assert.ok(s.after > s.before);
  assert.equal(page.rawText, GARBLED, "nothing changes until accepted");
  assert.equal(Q.accept(page), true);
  assert.equal(page.rawText, GOOD);
  assert.equal(page.textSource, "reread");
  assert.deepEqual(page.reread, { at: "2026-12-17T00:00:00.000Z", model: "qwen-vl" });
  assert.equal(page.imageBase64, IMG);
  assert.equal(page.sha256, "abc");
  assert.equal(page.rereadSuggestion, undefined);
  // A second re-read keeps the very first text for undo
  Q.suggest(page, `${GOOD} More.`); Q.accept(page);
  assert.equal(page.ocrOriginal.rawText, GARBLED);
  assert.equal(Q.undo(page), true);
  assert.equal(page.rawText, GARBLED);
  assert.equal(page.textSource, undefined);
  assert.equal(page.reread, undefined);
  assert.equal(Q.undo(page), false);
  Q.suggest(page, GOOD);
  assert.equal(Q.dismiss(page), true);
  assert.equal(page.rawText, GARBLED);
});

test("a page with a suggestion stays listed even when it scores fine", () => {
  const data = { exhibits: [{ id: "Exhibit 1", pages: [{ rawText: GOOD, imageBase64: IMG }] }] };
  assert.equal(Q.poorPages(data).length, 0);
  Q.suggest(data.exhibits[0].pages[0], GOOD);
  assert.equal(Q.poorPages(data).length, 1);
});

test("a photo with no text isn't listed, but a blank scanned page is", () => {
  const img = "data:image/jpeg;base64," + "A".repeat(3000);
  const caseData = { exhibits: [
    { id: 1, name: "photo.jpg", pages: [{ imageBase64: img, text: "" }] },
    { id: 2, name: "scan.pdf", pages: [{ imageBase64: img, text: "", sourceFile: "scan.pdf (Pg 1)" }] }
  ] };
  const found = Q.poorPages(caseData);
  assert.deepEqual(found.map(f => f.doc.name), ["scan.pdf"]);
});

test("an accepted re-read is listed so it can be undone", () => {
  const img = "data:image/jpeg;base64," + "A".repeat(3000);
  const page = { imageBase64: img, rawText: "Th3 l3ase r3quir3d", sourceFile: "scan.pdf (Pg 1)" };
  const caseData = { exhibits: [{ id: 1, name: "scan.pdf", pages: [page] }] };
  Q.suggest(page, "The lease required thirty days written notice before any lockout of the tenant.", { model: "vision" });
  assert.ok(Q.accept(page));
  assert.deepEqual(Q.rereadPages(caseData).map(r => [r.page, r.before, r.model]), [[1, "Th3 l3ase r3quir3d", "vision"]]);
  assert.ok(Q.undo(page));
  assert.equal(Q.rereadPages(caseData).length, 0);
});
