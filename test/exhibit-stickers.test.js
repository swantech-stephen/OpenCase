// Exhibit stickers and stamped trial copies (#566)
const test = require("node:test");
const assert = require("node:assert/strict");
const ES = require("../modules/exhibit-stickers");
const TrialExhibits = require("../modules/trial-exhibits");
const ProductionExport = require("../modules/production-export");
const CaseDocs = require("../modules/case-documents");
const { DEMO_CASES } = require("../modules/demo-cases");

const demo = (role = "PLAINTIFF") => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  c.partyRole = role;
  c.caseInfo = { ...(c.caseInfo || {}), caseNumber: "2026-CV-0042" };
  const exs = CaseDocs.exhibits(c).slice(0, 3);
  TrialExhibits.set(c, exs.map(ProductionExport.keyOf));
  return c;
};

test("one sticker per trial exhibit, with copies and skipped labels", () => {
  const c = demo();
  assert.deepEqual(ES.stickers(c).map(s => s.number), ["P-1", "P-2", "P-3"]);
  assert.equal(ES.stickers(c)[0].heading, "PLAINTIFF'S EXHIBIT");
  assert.equal(ES.stickers(c)[0].caseNo, "2026-CV-0042");
  const two = ES.stickers(c, { each: 2, skip: 4 });
  assert.equal(two.length, 10);
  assert.deepEqual(two.slice(0, 4), [null, null, null, null]);
  assert.deepEqual(two.slice(4).map(s => s.number), ["P-1", "P-1", "P-2", "P-2", "P-3", "P-3"]);
  assert.equal(ES.stickers(c, { each: 99 }).length, 3 * ES.MAX_EACH);
  assert.equal(ES.stickers(demo("DEFENDANT"))[0].heading, "DEFENDANT'S EXHIBIT");
});

test("the sheet places stickers on the label grid and starts a new page when full", () => {
  const c = demo();
  const html = ES.sheetHtml(c, { sheet: "5163", skip: 9, each: 1 });
  const pages = html.match(/class="es-page"/g);
  assert.equal(pages.length, 2);                              // 9 skipped + 1 fill the first 10-label page
  assert.match(html, /left:4\.34375in;top:8\.5in;width:4in;height:2in/);   // the 10th label, bottom right
  assert.match(html, /PLAINTIFF&#39;S EXHIBIT<\/div><div class="es-number"[^>]*>P-1<\/div><div class="es-case"[^>]*>Case No\. 2026-CV-0042/);
  assert.match(html, /left:0\.15625in;top:0\.5in[^>]*><div class="es-heading"[^>]*>PLAINTIFF&#39;S EXHIBIT<\/div><div class="es-number"[^>]*>P-2/);
  assert.equal(ES.sheetHtml({}, {}), "");
});

test("stamps: the sticker on the first page, Bates-style page numbers when asked", () => {
  const c = demo();
  assert.equal(ES.stampFor(c, "P-2", 0), "PLAINTIFF'S EXHIBIT P-2   Case No. 2026-CV-0042");
  assert.equal(ES.stampFor(c, "P-2", 1), "");
  assert.equal(ES.stampFor(c, "P-2", 0, { pageNumbers: true }), "PLAINTIFF'S EXHIBIT P-2   Case No. 2026-CV-0042   P-2-0001");
  assert.equal(ES.stampFor(c, "P-2", 11, { pageNumbers: true }), "P-2-0012");
  assert.equal(ES.stampFor({ partyRole: "DEFENDANT" }, "D-1", 0), "DEFENDANT'S EXHIBIT D-1");
  assert.equal(ES.fileName("P-3", "lease.docx"), "P-3 - lease (stamped).pdf");
});

test("a stamped PDF built from pages carries the stamp text", () => {
  const bytes = ProductionExport.buildPdf([{ text: "Lease", stamp: ES.stampFor(demo(), "P-1", 0) }, { text: "Page two", stamp: ES.stampFor(demo(), "P-1", 1, { pageNumbers: true }) }]);
  const text = Buffer.from(bytes).toString("latin1");
  assert.match(text, /\(PLAINTIFF'S EXHIBIT P-1   Case No\. 2026-CV-0042\) Tj/);
  assert.match(text, /\(P-1-0002\) Tj/);
});
