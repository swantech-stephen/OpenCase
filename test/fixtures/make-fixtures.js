// Regenerates the sample files in this folder:  node test/fixtures/make-fixtures.js
//   exif-sample.jpg  a small JPEG with camera, date, GPS and software tags
//   info-sample.pdf  a two-page PDF with document info fields
// Everything in them is fictional. No dependencies.
const fs = require("fs");
const path = require("path");

// 160x120 JPEG without any metadata
const BASE_JPEG = Buffer.from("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", "base64");

const TYPES = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5 };

const ascii = text => ({ type: TYPES.ASCII, count: text.length + 1, bytes: Buffer.from(text + "\0", "latin1") });
const short = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return { type: TYPES.SHORT, count: 1, bytes: b }; };
const long = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return { type: TYPES.LONG, count: 1, bytes: b }; };
const byte = n => ({ type: TYPES.BYTE, count: 1, bytes: Buffer.from([n]) });
const rationals = pairs => {
  const b = Buffer.alloc(pairs.length * 8);
  pairs.forEach(([num, den], i) => { b.writeUInt32LE(num, i * 8); b.writeUInt32LE(den, i * 8 + 4); });
  return { type: TYPES.RATIONAL, count: pairs.length, bytes: b };
};

/** Bytes an IFD takes up: entry table plus any values longer than 4 bytes */
function ifdSize(entries) {
  const data = entries.reduce((sum, [, v]) => sum + (v.bytes.length > 4 ? v.bytes.length + (v.bytes.length % 2) : 0), 0);
  return 2 + entries.length * 12 + 4 + data;
}

/** Writes an IFD that starts at "offset" in the TIFF block (little endian) */
function writeIfd(entries, offset) {
  entries = entries.slice().sort((a, b) => a[0] - b[0]);
  const table = Buffer.alloc(2 + entries.length * 12 + 4);
  table.writeUInt16LE(entries.length, 0);
  const data = [];
  let dataOffset = offset + table.length;
  entries.forEach(([tag, v], i) => {
    const at = 2 + i * 12;
    table.writeUInt16LE(tag, at);
    table.writeUInt16LE(v.type, at + 2);
    table.writeUInt32LE(v.count, at + 4);
    if (v.bytes.length <= 4) {
      v.bytes.copy(table, at + 8);
    } else {
      table.writeUInt32LE(dataOffset, at + 8);
      const padded = v.bytes.length % 2 ? Buffer.concat([v.bytes, Buffer.alloc(1)]) : v.bytes;
      data.push(padded);
      dataOffset += padded.length;
    }
  });
  return Buffer.concat([table, ...data]);
}

function buildExif() {
  const exifEntries = [
    [0x9003, ascii("2026:06:12 09:30:15")],      // DateTimeOriginal
    [0x9011, ascii("-04:00")],                   // OffsetTimeOriginal
    [0xa002, long(160)],                         // PixelXDimension
    [0xa003, long(120)],                         // PixelYDimension
    [0xa434, ascii("Fixture Lens 4.2mm f/1.8")]  // LensModel
  ];
  const gpsEntries = [
    [0x0001, ascii("N")],
    [0x0002, rationals([[33, 1], [44, 1], [5640, 100]])],
    [0x0003, ascii("W")],
    [0x0004, rationals([[84, 1], [23, 1], [1680, 100]])],
    [0x0005, byte(0)],
    [0x0006, rationals([[3120, 10]])]
  ];
  // The two pointers have a fixed size, so their targets can be worked out first
  const ifd0Template = [
    [0x010e, ascii("Fixture photo of a transmission")],
    [0x010f, ascii("Fixture Camera Co")],
    [0x0110, ascii("FC-100")],
    [0x0112, short(1)],
    [0x0131, ascii("Fixture Editor 2.1")],
    [0x0132, ascii("2026:06:12 18:45:00")],
    [0x013b, ascii("Alex Example")],
    [0x8298, ascii("(c) 2026 Alex Example")],
    [0x8769, long(0)],
    [0x8825, long(0)]
  ];
  const ifd0At = 8;
  const exifAt = ifd0At + ifdSize(ifd0Template);
  const gpsAt = exifAt + ifdSize(exifEntries);
  const ifd0 = ifd0Template.map(([tag, v]) => (tag === 0x8769 ? [tag, long(exifAt)] : tag === 0x8825 ? [tag, long(gpsAt)] : [tag, v]));

  const header = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
  const tiff = Buffer.concat([header, writeIfd(ifd0, ifd0At), writeIfd(exifEntries, exifAt), writeIfd(gpsEntries, gpsAt)]);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const segment = Buffer.alloc(4);
  segment.writeUInt16BE(0xffe1, 0);
  segment.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([segment, body]);
}

function buildJpeg() {
  // SOI, then our APP1 (EXIF), then the rest of the original file
  return Buffer.concat([BASE_JPEG.subarray(0, 2), buildExif(), BASE_JPEG.subarray(2)]);
}

function buildPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    stream("BT /F1 24 Tf 72 700 Td (Repair invoice 4471 - page 1) Tj ET"),
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
    stream("BT /F1 24 Tf 72 700 Td (Repair invoice 4471 - page 2) Tj ET"),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Title (Repair Invoice 4471) /Author (Midtown Transmission) /Subject (Invoice) /Creator (SuperSuit fixture) /Producer (make-fixtures.js) /CreationDate (D:20260612093015-04'00') /ModDate (D:20260613101500Z) >>"
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => { out += `${String(o).padStart(10, "0")} 00000 n \n`; });
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 8 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

function stream(content) {
  return `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
}

fs.writeFileSync(path.join(__dirname, "exif-sample.jpg"), buildJpeg());
fs.writeFileSync(path.join(__dirname, "info-sample.pdf"), buildPdf());
console.log("Wrote exif-sample.jpg and info-sample.pdf");
