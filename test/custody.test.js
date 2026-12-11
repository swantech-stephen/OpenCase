const test = require("node:test");
const assert = require("node:assert");
const Custody = require("../modules/custody");

const H = "a".repeat(64);
const webEx = () => ({
  id: "Exhibit 3", uid: "u3", userDescription: "Web page https://example.com/post",
  pages: [{ original: { id: "o1", name: "page.png", type: "image/png", size: 2048, sha256: H, uploadedAt: "2026-03-01T10:00:05Z" } }],
  capture: { at: "2026-03-01T10:00:00Z", url: "https://example.com/post", finalUrl: "https://example.com/post", ip: "93.184.216.34", status: 200, files: [{ name: "page.warc", sha256: "b".repeat(64) }] }
});

test("events: capture, receipt, production and checks, oldest first", () => {
  const ex = webEx();
  const c = { productions: [{ number: 1, date: "2026-04-02", servedTo: "Defense counsel", exhibits: [{ key: "u3", batesStart: "PLTF-000001", batesEnd: "PLTF-000002", requests: [4], fingerprint: `2|PLTF-000001|PLTF-000002|${H}` }] }] };
  const check = Custody.recordCheck(ex, { original: ex.pages[0].original, sha256: H, at: "2026-04-01T09:00:00Z" });
  assert.strictEqual(check.ok, true);
  const ev = Custody.events(c, ex);
  assert.deepStrictEqual(ev.map(e => e.what.split(" (")[0].split(":")[0]), ["Web page captured by the server", "Capture file", "Original file received", "Checksum checked", "Produced"]);
  assert.match(ev[4].detail, /Bates PLTF-000001 – PLTF-000002 · to Defense counsel · for RFP 4/);
  assert.strictEqual(ev[4].sha256, H);
  assert.strictEqual(Custody.recordCheck(ex, { original: ex.pages[0].original, sha256: "c".repeat(64) }).ok, false);
  assert.match(Custody.events(c, ex).pop().what, /DOES NOT MATCH/);
});

test("report escapes and says when nothing is recorded", () => {
  const html = Custody.reportHtml({}, [{ id: "Exhibit 1", userDescription: "<b>x</b>", pages: [] }]);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /No custody history/);
});

test("declarations: kind, hashes and the court's rule", () => {
  const ex = webEx();
  Custody.recordCheck(ex, { original: ex.pages[0].original, sha256: H, at: "2026-04-01T09:00:00Z" });
  assert.strictEqual(Custody.suggestedKind(ex), "electronic");
  const fed = Custody.declaration({ caseInfo: { jurisdiction: "US" } }, ex);
  assert.strictEqual(fed.title, "Certification of Electronic Records");
  const text = fed.paragraphs.join(" ");
  assert.match(text, /captured by the OpenCase server/);
  assert.match(text, new RegExp(`page.png: SHA-256 ${H}`));
  assert.match(text, /matched the value recorded/);
  assert.match(text, /902\(13\) and 902\(14\)/);
  assert.match(fed.sworn, /1746/);
  const ga = Custody.declaration({ caseInfo: { jurisdiction: "GA" } }, ex, "custodian");
  assert.match(ga.paragraphs.join(" "), /24-9-902\(11\)/);
  assert.strictEqual(ga.notary, true);
  assert.strictEqual(Custody.suggestedKind({ pages: [{ original: { id: "x", type: "image/jpeg" } }] }), "personal");
  assert.match(Custody.declaration({}, { id: "Exhibit 9", pages: [] }, "personal").paragraphs.join(" "), /your court's rule/);
});
