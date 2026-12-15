// Email files (#125): .eml (MIME) and Outlook .msg parsing
const test = require("node:test");
const assert = require("node:assert");
const EmailFiles = require("../modules/email-files");

const EML = [
  "From: =?utf-8?B?Sm9zw6kgUGFyaw==?= <jose@example.com>",
  "To: Ann <ann@example.com>",
  "Cc: bob@example.com",
  "Date: Tue, 05 May 2026 14:30:00 -0400",
  "Subject: =?iso-8859-1?Q?Caf=E9_lease?=",
  'Content-Type: multipart/mixed; boundary="XX"',
  "",
  "--XX",
  'Content-Type: multipart/alternative; boundary="YY"',
  "",
  "--YY",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "The rent is =E2=82=AC900.=",
  " See attached.",
  "--YY",
  "Content-Type: text/html",
  "",
  "<p>The rent</p>",
  "--YY--",
  "--XX",
  'Content-Type: application/pdf; name="lease.pdf"',
  'Content-Disposition: attachment; filename="lease.pdf"',
  "Content-Transfer-Encoding: base64",
  "",
  "JVBERi0xLjQK",
  "--XX--",
  ""
].join("\r\n");

test(".eml: encoded headers, quoted-printable text, base64 attachment", () => {
  const e = EmailFiles.parse("a.eml", Buffer.from(EML, "latin1"));
  assert.strictEqual(e.from, "José Park <jose@example.com>");
  assert.strictEqual(e.subject, "Café lease");
  assert.strictEqual(e.date, "2026-05-05T18:30:00.000Z");
  assert.strictEqual(e.text, "The rent is €900. See attached.");
  assert.deepStrictEqual(e.attachments.map(a => [a.name, a.type, Buffer.from(a.bytes).toString()]), [["lease.pdf", "application/pdf", "%PDF-1.4\n"]]);
  const f = EmailFiles.metadataFields(e);
  assert.strictEqual(f.author, "José Park <jose@example.com>");
  assert.strictEqual(f.recipients, "Ann <ann@example.com>; bob@example.com");
  assert.strictEqual(f.created, "2026-05-05T18:30:00.000Z");
  assert.match(EmailFiles.pageText(e, ["Attachments: lease.pdf (Exhibit 2)"]), /^From: José Park[\s\S]*Subject: Café lease\n\nAttachments: lease\.pdf \(Exhibit 2\)\n\nThe rent/);
});

test(".eml: HTML-only body becomes text", () => {
  const e = EmailFiles.parse("b.eml", Buffer.from("Subject: Hi\r\nContent-Type: text/html\r\n\r\n<p>Hello &amp; welcome</p><br>Bye", "latin1"));
  assert.strictEqual(e.text, "Hello & welcome\n\nBye");
});

// A minimal Compound File Binary writer: 512-byte sectors, every stream in regular sectors (mini-stream cutoff 0)
function buildCfb(tree) {
  // tree: { name: Uint8Array | { ...children } } under the root
  const entries = [{ name: "Root Entry", type: 5, kids: [] }];
  const add = (obj, parent) => Object.entries(obj).forEach(([name, v]) => {
    const e = v instanceof Uint8Array ? { name, type: 2, data: v } : { name, type: 1, kids: [] };
    entries.push(e); parent.kids.push(entries.length - 1);
    if (e.type === 1) add(v, e);
  });
  add(tree, entries[0]);
  const S = 512, sectors = [], fat = [];
  const place = bytes => {
    const n = Math.max(1, Math.ceil(bytes.length / S)), start = sectors.length;
    for (let i = 0; i < n; i++) { const s = new Uint8Array(S); s.set(bytes.subarray(i * S, (i + 1) * S)); sectors.push(s); fat.push(i === n - 1 ? 0xfffffffe : start + i + 1); }
    return start;
  };
  entries.forEach(e => { if (e.data) e.start = place(e.data); });
  const dir = new Uint8Array(Math.ceil(entries.length / 4) * S);
  entries.forEach(e => (e.kids || []).forEach((k, j) => { entries[k].right = j + 1 < e.kids.length ? e.kids[j + 1] : 0xffffffff; }));
  entries.forEach((e, i) => {
    const d = new DataView(dir.buffer, i * 128, 128);
    for (let c = 0; c < e.name.length; c++) d.setUint16(c * 2, e.name.charCodeAt(c), true);
    d.setUint16(64, (e.name.length + 1) * 2, true); d.setUint8(66, e.type);
    d.setUint32(68, 0xffffffff, true); d.setUint32(72, e.right ?? 0xffffffff, true);
    d.setUint32(76, e.kids && e.kids.length ? e.kids[0] : 0xffffffff, true);
    d.setUint32(116, e.data ? e.start : 0xfffffffe, true); d.setUint32(120, e.data ? e.data.length : 0, true);
  });
  const dirStart = place(dir);
  const fatStart = sectors.length; sectors.push(new Uint8Array(S)); fat.push(0xfffffffd);
  const fd = new DataView(sectors[fatStart].buffer);
  for (let i = 0; i < 128; i++) fd.setUint32(i * 4, i < fat.length ? fat[i] : 0xffffffff, true);
  const head = new Uint8Array(S), h = new DataView(head.buffer);
  h.setUint32(0, 0xe011cfd0, true); h.setUint32(4, 0xe11ab1a1, true);
  h.setUint16(30, 9, true); h.setUint16(32, 6, true); h.setUint32(44, 1, true);
  h.setUint32(48, dirStart, true); h.setUint32(56, 0, true); h.setUint32(60, 0xfffffffe, true); h.setUint32(68, 0xfffffffe, true);
  for (let i = 0; i < 109; i++) h.setUint32(76 + i * 4, i === 0 ? fatStart : 0xffffffff, true);
  const out = new Uint8Array(S * (1 + sectors.length)); out.set(head); sectors.forEach((s, i) => out.set(s, S * (i + 1)));
  return out;
}
const u16 = s => new Uint8Array(Buffer.from(s + "\0", "utf16le"));

test(".msg: sender, recipients, subject, body, date and attachments", () => {
  const props = new Uint8Array(32 + 16); const pv = new DataView(props.buffer);
  pv.setUint32(32, 0x00390040, true);
  const ft = (Date.UTC(2026, 4, 5, 18, 30) + 11644473600000) * 10000;
  pv.setUint32(40, ft % 4294967296, true); pv.setUint32(44, Math.floor(ft / 4294967296), true);
  const msg = buildCfb({
    "__substg1.0_0037001F": u16("Lease"),
    "__substg1.0_0C1A001F": u16("José Park"),
    "__substg1.0_5D01001F": u16("jose@example.com"),
    "__substg1.0_0E04001F": u16("Ann"),
    "__substg1.0_0E03001F": u16("Bob"),
    "__substg1.0_1000001F": u16("The rent is due.\r\nThanks"),
    "__properties_version1.0": props,
    "__attach_version1.0_#00000000": {
      "__substg1.0_3707001F": u16("lease.pdf"),
      "__substg1.0_370E001F": u16("application/pdf"),
      "__substg1.0_37010102": new Uint8Array(Buffer.from("%PDF-1.4\n"))
    }
  });
  const e = EmailFiles.parse("m.msg", msg);
  assert.strictEqual(e.from, "José Park <jose@example.com>");
  assert.strictEqual(e.to, "Ann");
  assert.strictEqual(e.cc, "Bob");
  assert.strictEqual(e.subject, "Lease");
  assert.strictEqual(e.text, "The rent is due.\nThanks");
  assert.strictEqual(e.date, "2026-05-05T18:30:00.000Z");
  assert.deepStrictEqual(e.attachments.map(a => [a.name, a.type, Buffer.from(a.bytes).toString()]), [["lease.pdf", "application/pdf", "%PDF-1.4\n"]]);
});

test("isEmail", () => {
  assert.ok(EmailFiles.isEmail("a.EML") && EmailFiles.isEmail("b.msg"));
  assert.ok(!EmailFiles.isEmail("c.pdf"));
});

test("the written date keeps the sender's clock and zone", () => {
  const E = require("../modules/email-files");
  assert.strictEqual(E.writtenDate("Mon, 3 Mar 2025 21:30:00 -0500"), "2025-03-03T21:30-05:00");
  assert.strictEqual(E.writtenDate("Tue, 4 Mar 2025 02:30:00 +0000 (UTC)"), "2025-03-04T02:30+00:00");
  assert.strictEqual(E.writtenDate("nonsense"), "");
});

test("old zone names keep the sender's day: an evening EST email isn't dated the next day", () => {
  assert.strictEqual(EmailFiles.writtenDate("Mon, 3 Mar 2025 21:30 EST"), "2025-03-03T21:30-05:00");
  assert.strictEqual(EmailFiles.writtenDate("Mon, 3 Mar 2025 21:30:00 PDT"), "2025-03-03T21:30-07:00");
  assert.strictEqual(EmailFiles.writtenDate("Mon, 3 Mar 2025 21:30:00 GMT"), "2025-03-03T21:30+00:00");
});

test("a date with no zone keeps its clock time whatever this computer's time zone is", () => {
  const { execFileSync } = require("node:child_process");
  const out = execFileSync(process.execPath, ["-e", 'process.stdout.write(require("./modules/email-files").writtenDate("Mon, 3 Mar 2025 21:30:00"))'],
    { cwd: require("node:path").join(__dirname, ".."), env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.strictEqual(out, "2025-03-03T21:30+00:00");
});
