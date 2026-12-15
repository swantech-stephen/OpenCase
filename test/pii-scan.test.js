const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/pii-scan");

test("finds SSNs, tax IDs, card and account numbers, birth dates and listed names", () => {
  const t = "Name: Jane Roe  SSN: 123-45-6789  DOB: 03/14/1987\nEIN 12-3456789. Card 4111 1111 1111 1111.\nAccount No. 00123456789 at the bank. Her son Timmy Roe was there.";
  const hits = P.scanText(t, { terms: ["Timmy Roe"] });
  assert.deepStrictEqual(hits.map(h => [h.kind, h.text]), [
    ["ssn", "123-45-6789"], ["dob", "03/14/1987"], ["tin", "12-3456789"], ["card", "4111 1111 1111 1111"], ["account", "00123456789"], ["term", "Timmy Roe"]]);
  assert.strictEqual(P.masked(hits[0]), "XXX-XX-6789");
  assert.strictEqual(P.masked(hits[3]), "XXXX XXXX XXXX 1111");
  assert.strictEqual(P.masked(hits[4]), "XXXXXXX6789");
  assert.strictEqual(P.masked(hits[1]), "1987");
  assert.strictEqual(P.masked(hits[5]), "T.R.");
});

test("ordinary numbers and dates aren't flagged", () => {
  const t = "Case No. 2025-CV-001234. On 03/14/2025 he paid $1,234,567. Call 404-555-1234. Invoice 123456789.";
  assert.deepStrictEqual(P.scanText(t), []);
  assert.ok(!P.luhn("4111111111111112"));
});

test("boxes cover the hit's words, one per line, in page fractions", () => {
  const words = [
    { text: "SSN:", bbox: { x0: 100, y0: 200, x1: 160, y1: 220 } },
    { text: "123-45-", bbox: { x0: 170, y0: 200, x1: 260, y1: 220 } },
    { text: "6789", bbox: { x0: 265, y0: 200, x1: 320, y1: 220 } },
    { text: "Timmy", bbox: { x0: 700, y0: 300, x1: 780, y1: 320 } },
    { text: "Roe", bbox: { x0: 100, y0: 330, x1: 150, y1: 350 } }
  ];
  const [box] = P.boxesFor({ text: "123-45-6789" }, words, 1000, 1000, { pad: 0 });
  assert.deepStrictEqual(box, { x: 0.17, y: 0.2, w: 0.15, h: 0.02 });
  assert.strictEqual(P.boxesFor({ text: "Timmy Roe" }, words, 1000, 1000).length, 2);
  assert.deepStrictEqual(P.boxesFor({ text: "999-99-9999" }, words, 1000, 1000), []);
  const page = { annotations: [] };
  assert.strictEqual(P.addRedactions(page, [box, box], () => "x"), 1);
  assert.strictEqual(page.annotations[0].type, "redact");
});

test("the agent tools are registered and listed as a skill", () => {
  const fs = require("fs");
  const src = fs.readFileSync(require("path").join(__dirname, "../modules/agent-tool-pii-scan.js"), "utf8");
  assert.match(src, /name: "find_personal_info"/);
  assert.match(src, /name: "redact_personal_info"/);
  const Skills = require("../modules/agent-skills");
  const all = JSON.stringify(Skills);
  assert.match(fs.readFileSync(require("path").join(__dirname, "../modules/agent-skills.js"), "utf8"), /"find_personal_info", "redact_personal_info"/);
});

test("a name or number that appears twice on a page gets a box at each place", () => {
  const w = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + 60, y1: y0 + 20 } });
  const words = [w("Timmy", 100, 100), w("Roe", 170, 100), w("lives", 240, 100), w("with", 100, 200), w("Timmy", 170, 200), w("Roe.", 240, 200)];
  const text = "Timmy Roe lives with Timmy Roe.";
  const hits = P.scanText(text, { terms: ["Timmy Roe"] });
  assert.strictEqual(hits.length, 2);
  const boxes = P.boxesForHits(hits, words, 1000, 1000, { pad: 0 });
  assert.deepStrictEqual(boxes.map(b => b.map(r => r.y)), [[0.1], [0.2]]);
  // A third mention the OCR didn't read is reported, not boxed over an earlier one
  assert.deepStrictEqual(P.boxesFor({ text: "Timmy Roe" }, words, 1000, 1000, { occurrence: 2 }), []);
  // Different hits on one page aren't affected
  const mixed = P.boxesForHits([{ text: "Timmy Roe" }, { text: "lives" }], words, 1000, 1000, { pad: 0 });
  assert.deepStrictEqual(mixed.map(b => b[0].x), [0.1, 0.24]);
});
