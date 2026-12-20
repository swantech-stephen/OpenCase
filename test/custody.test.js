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
  assert.match(text, /captured by the SuperSuit server/);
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

test("originals are listed once even when several pages share a file", () => {
  const o = { id: "o1", name: "a.pdf" };
  assert.deepStrictEqual(Custody.originalsOf({ pages: [{ original: o }, { original: o }, {}, null, { original: { id: "o2", name: "b.pdf" } }] }).map(x => x.id), ["o1", "o2"]);
  assert.deepStrictEqual(Custody.originalsOf(null), []);
});

test("phone, message, email and forensic history; a withheld production says so", () => {
  const ex = {
    id: "Exhibit 4", uid: "u4",
    pages: [{ original: { id: "o", name: "chat.txt", size: 3 * 1048576, sha256: H, uploadedAt: "2026-02-01T00:00:00Z", lastModified: "2026-01-15T12:00:00Z" } }],
    messageImport: { count: 120, kind: "WhatsApp", participants: ["Ann", "Bob"], sha256: H },
    phoneSource: { at: "2026-01-31T00:00:00Z", where: "iPhone backup", path: "Media/x", reason: "names Bob" },
    emailAttachments: [{}, {}],
    forensics: [{ at: "2026-02-02T00:00:00Z", page: 0, warnings: ["edited"] }]
  };
  const c = { productions: [{ number: 2, date: "2026-03-01", exhibits: [{ key: "u4", withheld: true, batesStart: "P-1", batesEnd: "P-1" }] }] };
  const ev = Custody.events(c, ex);
  const whats = ev.map(e => e.what);
  assert.strictEqual(whats[0], "File last modified (as reported by the device it came from)");
  assert.ok(whats.includes("Taken from a phone (Search a phone)"));
  assert.ok(whats.some(w => /Original file received \(message export\)/.test(w)));
  assert.match(ev.find(e => e.what === "Messages imported").detail, /120 messages, WhatsApp, between Ann, Bob/);
  assert.match(ev.find(e => /Original file/.test(e.what)).detail, /3\.0 MB/);
  assert.match(ev.find(e => /Email attachments/.test(e.what)).detail, /^2 attachments$/);
  assert.match(ev.find(e => /Forensic/.test(e.what)).detail, /page 1, 1 warning$/);
  const w = ev.find(e => /Withheld/.test(e.what));
  assert.match(w.what, /production 2 as privileged/);
  assert.strictEqual(w.detail, "Bates P-1");
  assert.strictEqual(w.sha256, "");
  // Another exhibit's production isn't listed
  assert.ok(!Custody.events(c, { ...ex, uid: "other" }).some(e => /production/.test(e.what)));
});

test("a check without a checksum, or against a file with none, isn't a match", () => {
  const ex = {};
  assert.strictEqual(Custody.recordCheck(ex, { original: { name: "a", sha256: "" }, sha256: "" }).ok, false);
  assert.strictEqual(Custody.recordCheck(ex, { original: null, sha256: H }).ok, false);
  assert.strictEqual(ex.custody.length, 2);
});

test("a messages declaration and a personal one with the file's hash; no unfilled rule left in a federal case", () => {
  const msg = { id: "Exhibit 5", userDescription: "Texts with Bob.", messageImport: { count: 12, kind: "iMessage" }, pages: [{ original: { id: "o", name: "t.txt", sha256: H } }] };
  const d = Custody.declaration({}, msg);
  assert.strictEqual(d.kind, "electronic");
  assert.match(d.paragraphs.join(" "), /Exhibit 5 \(Texts with Bob\) was created from an export of 12 messages made with the iMessage/);
  assert.match(d.paragraphs.join(" "), /its SHA-256 hash value/);
  const photo = Custody.declaration({ caseInfo: { jurisdiction: "US" } }, { id: "Exhibit 6", pages: [{ original: { id: "p", type: "image/png", sha256: H } }] });
  assert.strictEqual(photo.kind, "personal");
  assert.match(photo.paragraphs.join(" "), new RegExp(`hash value, recorded when it was added to my case file, is ${H}`));
  assert.match(photo.rule, /901\(b\)\(1\)/);
  assert.doesNotMatch(photo.paragraphs.join(" "), /your court's rule/);
});
