// Run with: npm test
// Exhibit metadata: normalizing what exifr and pdf.js return, building records and the rows shown for them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../modules/exhibit-metadata");

const HASH = "a".repeat(64);

test("kindOf uses the MIME type, then the extension", () => {
  assert.equal(M.kindOf("photo.JPG", ""), "image");
  assert.equal(M.kindOf("scan", "image/png"), "image");
  assert.equal(M.kindOf("invoice.pdf", "application/octet-stream"), "pdf");
  assert.equal(M.kindOf("notes.txt", "text/plain"), "other");
  assert.equal(M.kindOf(undefined, undefined), "other");
});

test("EXIF and XMP dates keep their wall-clock time and any offset", () => {
  assert.equal(M.parseDate("2026:06:12 09:30:15"), "2026-06-12T09:30:15");
  assert.equal(M.parseDate("2026:06:12 09:30:15", "-04:00"), "2026-06-12T09:30:15-04:00");
  assert.equal(M.parseDate("2026-06-12T09:30:15.250Z"), "2026-06-12T09:30:15Z");
  assert.equal(M.parseDate("2026-06-12T09:30:15+0530"), "2026-06-12T09:30:15+05:30");
  assert.equal(M.parseDate("2026-06-12"), "2026-06-12");
  assert.equal(M.parseDate(new Date("2026-06-12T09:30:15Z")), "2026-06-12T09:30:15.000Z");
});

test("impossible or empty dates are dropped", () => {
  for (const bad of ["0000:00:00 00:00:00", "2026:13:01 00:00:00", "2026:02:30 10:00:00", "2026:06:12 25:00:00", "yesterday", "", null, undefined, 42, {}]) {
    assert.equal(M.parseDate(bad), "", String(bad));
  }
  assert.equal(M.parseDate(new Date("nope")), "");
  assert.equal(M.parseDate("2024:02:29 10:00:00"), "2024-02-29T10:00:00");
  assert.equal(M.parseDate("2025:02:29 10:00:00"), "");
});

test("PDF dates cover full, partial and odd forms", () => {
  assert.equal(M.parsePdfDate("D:20260612093015-04'00'"), "2026-06-12T09:30:15-04:00");
  assert.equal(M.parsePdfDate("D:20260613101500Z"), "2026-06-13T10:15:00Z");
  assert.equal(M.parsePdfDate("D:20260613101500+05'30"), "2026-06-13T10:15:00+05:30");
  assert.equal(M.parsePdfDate("D:20260613"), "2026-06-13");
  assert.equal(M.parsePdfDate("D:202606"), "2026-06");
  assert.equal(M.parsePdfDate("D:2026"), "2026");
  assert.equal(M.parsePdfDate("20260613101500"), "2026-06-13T10:15:00");
  assert.equal(M.parsePdfDate("2026-06-13T10:15:00Z"), "2026-06-13T10:15:00Z");
  assert.equal(M.parsePdfDate("D:20261301"), "");
  assert.equal(M.parsePdfDate("not a date"), "");
  assert.equal(M.parsePdfDate(undefined), "");
});

test("file modified times become UTC text", () => {
  assert.equal(M.toIsoUtc(Date.UTC(2026, 5, 12, 13, 30, 15)), "2026-06-12T13:30:15Z");
  assert.equal(M.toIsoUtc(0), "");
  assert.equal(M.toIsoUtc(-5), "");
  assert.equal(M.toIsoUtc(NaN), "");
  assert.equal(M.toIsoUtc(null), "");
  assert.equal(M.toIsoUtc("2026-06-12T13:30:15Z"), "2026-06-12T13:30:15Z");
});

test("dates are formatted by hand, without the viewer's time zone", () => {
  assert.equal(M.formatDate("2026-06-12T09:30:15"), "Jun 12, 2026, 9:30:15 AM");
  assert.equal(M.formatDate("2026-06-12T00:05:00"), "Jun 12, 2026, 12:05:00 AM");
  assert.equal(M.formatDate("2026-06-12T12:00:00"), "Jun 12, 2026, 12:00:00 PM");
  assert.equal(M.formatDate("2026-06-12T21:30:15-04:00"), "Jun 12, 2026, 9:30:15 PM (UTC-04:00)");
  assert.equal(M.formatDate("2026-06-12T21:30:15Z"), "Jun 12, 2026, 9:30:15 PM (UTC)");
  assert.equal(M.formatDate("2026-06-12"), "Jun 12, 2026");
  assert.equal(M.formatDate("2026-06"), "Jun 2026");
  assert.equal(M.formatDate("2026"), "2026");
  assert.equal(M.formatDate("garbage"), "");
  assert.equal(M.formatDate(undefined), "");
});

test("GPS: degrees/minutes/seconds with hemisphere become signed decimals", () => {
  const gps = M.normalizeGps({
    GPSLatitudeRef: "N", GPSLatitude: [33, 44, 56.4],
    GPSLongitudeRef: "W", GPSLongitude: [84, 23, 16.8],
    GPSAltitudeRef: new Uint8Array([0]), GPSAltitude: 312
  });
  assert.deepEqual(gps, { latitude: 33.749, longitude: -84.388, altitude: 312 });
});

test("GPS: exifr's decimal latitude/longitude win, southern and below-sea-level values are negative", () => {
  assert.deepEqual(M.normalizeGps({ latitude: -33.8688, longitude: 151.2093 }), { latitude: -33.8688, longitude: 151.2093 });
  const south = M.normalizeGps({ GPSLatitudeRef: "S", GPSLatitude: [10, 30, 0], GPSLongitudeRef: "E", GPSLongitude: [20, 0, 0], GPSAltitudeRef: 1, GPSAltitude: 12.34 });
  assert.deepEqual(south, { latitude: -10.5, longitude: 20, altitude: -12.3 });
});

test("GPS: missing, zero, out of range or garbled positions are ignored", () => {
  assert.equal(M.normalizeGps(undefined), null);
  assert.equal(M.normalizeGps({}), null);
  assert.equal(M.normalizeGps({ latitude: 0, longitude: 0 }), null);
  assert.equal(M.normalizeGps({ latitude: 91, longitude: 10 }), null);
  assert.equal(M.normalizeGps({ latitude: 10, longitude: 181 }), null);
  assert.equal(M.normalizeGps({ GPSLatitude: ["x", 1, 2], GPSLatitudeRef: "N", GPSLongitude: [1, 2, 3], GPSLongitudeRef: "E" }), null);
  assert.equal(M.normalizeGps({ latitude: 10 }), null);
  assert.deepEqual(M.normalizeGps({ latitude: 10, longitude: 20, GPSAltitude: 9e9 }), { latitude: 10, longitude: 20 });
});

test("coordinates read as degrees with a hemisphere letter", () => {
  assert.equal(M.formatCoordinates(33.749, -84.388), "33.74900° N, 84.38800° W");
  assert.equal(M.formatCoordinates(-33.8688, 151.2093), "33.86880° S, 151.20930° E");
  assert.equal(M.formatCoordinates("x", 1), "");
  assert.equal(M.formatCoordinates(95, 1), "");
});

test("normalizeImage picks the fields a camera writes", () => {
  const fields = M.normalizeImage({
    Make: "Fixture Camera Co", Model: "FC-100", LensModel: "Fixture Lens", Software: "Fixture Editor 2.1",
    DateTimeOriginal: "2026:06:12 09:30:15", OffsetTimeOriginal: "-04:00", ModifyDate: "2026:06:12 18:45:00",
    Orientation: 6, ExifImageWidth: 4032, ExifImageHeight: 3024,
    Artist: "Alex Example", Copyright: "(c) 2026 Alex Example", ImageDescription: "Transmission",
    latitude: 33.749, longitude: -84.388
  });
  assert.deepEqual(fields, {
    dateTaken: "2026-06-12T09:30:15-04:00",
    dateModified: "2026-06-12T18:45:00",
    make: "Fixture Camera Co", model: "FC-100", lens: "Fixture Lens", software: "Fixture Editor 2.1",
    description: "Transmission", artist: "Alex Example", copyright: "(c) 2026 Alex Example",
    orientation: 6, width: 4032, height: 3024,
    gps: { latitude: 33.749, longitude: -84.388 }
  });
});

test("normalizeImage falls back to XMP names and unwraps language values", () => {
  const fields = M.normalizeImage({
    CreateDate: "2025-01-02T03:04:05+01:00",
    CreatorTool: "Some Editor",
    title: { lang: "x-default", value: "Front of the house" },
    creator: ["Pat Example", "Sam Example"],
    rights: { "x-default": "All rights reserved" }
  });
  assert.equal(fields.dateTaken, "2025-01-02T03:04:05+01:00");
  assert.equal(fields.software, "Some Editor");
  assert.equal(fields.title, "Front of the house");
  assert.equal(fields.artist, "Pat Example, Sam Example");
  assert.equal(fields.copyright, "All rights reserved");
});

test("normalizeImage ignores nonsense without throwing", () => {
  assert.deepEqual(M.normalizeImage(undefined), {});
  assert.deepEqual(M.normalizeImage(null), {});
  assert.deepEqual(M.normalizeImage("text"), {});
  assert.deepEqual(M.normalizeImage({ Make: "   ", Model: {}, DateTimeOriginal: "0000:00:00 00:00:00", Orientation: 99, ExifImageWidth: -1, ExifImageHeight: 5, Software: "a\u0000b\tc" }), { software: "a b c" });
});

test("normalizePdf reads the info dictionary and falls back to XMP", () => {
  const fields = M.normalizePdf({
    info: { Title: "Repair Invoice 4471", Author: "Midtown Transmission", Creator: "Writer", Producer: "Lib 1.0", CreationDate: "D:20260612093015-04'00'", ModDate: "D:20260613101500Z", PDFFormatVersion: "1.4" },
    xmp: { "dc:title": "ignored", "dc:description": "From XMP", "xmp:modifydate": "2030-01-01T00:00:00Z" },
    numPages: 2
  });
  assert.deepEqual(fields, {
    title: "Repair Invoice 4471", author: "Midtown Transmission", subject: "From XMP", creator: "Writer", producer: "Lib 1.0",
    created: "2026-06-12T09:30:15-04:00", modified: "2026-06-13T10:15:00Z", pdfVersion: "1.4", pageCount: 2
  });
});

test("normalizePdf copes with missing or odd input", () => {
  assert.deepEqual(M.normalizePdf(), {});
  assert.deepEqual(M.normalizePdf({ info: null, xmp: "x", numPages: 0 }), {});
  assert.deepEqual(M.normalizePdf({ info: { Title: 5, Author: ["a", "b"], CreationDate: "garbage" }, numPages: "3" }), { title: "5", author: "a, b", pageCount: 3 });
});

test("buildRecord stores the file details and cleans bad values", () => {
  const now = new Date("2026-07-01T00:00:00Z");
  const rec = M.buildRecord({
    original: { id: "abc", name: "photo.jpg", type: "image/jpeg", size: 2048, sha256: HASH.toUpperCase(), lastModified: Date.UTC(2026, 5, 12, 13, 30, 15) },
    fields: { make: "X" }, now
  });
  assert.deepEqual(rec, {
    originalId: "abc", kind: "image",
    file: { name: "photo.jpg", type: "image/jpeg", size: 2048, lastModified: "2026-06-12T13:30:15Z", sha256: HASH },
    fields: { make: "X" }, error: "", extractedAt: "2026-07-01T00:00:00.000Z"
  });

  const bare = M.buildRecord({ original: { name: "", size: -1, sha256: "short", lastModified: null }, now });
  assert.equal(bare.originalId, "");
  assert.equal(bare.kind, "other");
  assert.deepEqual(bare.file, { name: "Unnamed file", type: "", size: null, lastModified: "", sha256: "" });
  assert.deepEqual(M.buildRecord().fields, {});
});

test("describe lists labelled rows with friendly values", () => {
  const rec = M.buildRecord({
    original: { id: "abc", name: "photo.jpg", type: "image/jpeg", size: 2048, sha256: HASH, lastModified: Date.UTC(2026, 5, 12, 13, 30, 15) },
    fields: M.normalizeImage({
      Make: "Fixture Camera Co", Model: "FC-100", DateTimeOriginal: "2026:06:12 09:30:15", OffsetTimeOriginal: "-04:00",
      Orientation: 6, ExifImageWidth: 160, ExifImageHeight: 120, latitude: 33.749, longitude: -84.388, GPSAltitude: 312
    })
  });
  const { rows, note } = M.describe(rec);
  const byLabel = Object.fromEntries(rows.map(r => [r.label, r.value]));
  assert.equal(note, "");
  assert.equal(byLabel["Source file"], "photo.jpg");
  assert.equal(byLabel["Size"], "2.0 KB (2,048 bytes)");
  assert.equal(byLabel["File modified"], "Jun 12, 2026, 1:30:15 PM (UTC)");
  assert.equal(byLabel["SHA-256"], HASH);
  assert.equal(rows.find(r => r.label === "SHA-256").mono, true);
  assert.equal(byLabel["Date taken"], "Jun 12, 2026, 9:30:15 AM (UTC-04:00)");
  assert.equal(byLabel["Camera"], "Fixture Camera Co FC-100");
  assert.equal(byLabel["Orientation"], "Turned right (90° clockwise)");
  assert.equal(byLabel["Dimensions"], "160 × 120 px");
  assert.equal(byLabel["Location"], "33.74900° N, 84.38800° W");
  assert.equal(byLabel["Altitude"], "312 m");
});

test("describe doesn't repeat the make when the model already starts with it", () => {
  const rec = M.buildRecord({ original: { name: "a.jpg", type: "image/jpeg" }, fields: { make: "Canon", model: "Canon EOS R5" } });
  assert.equal(M.describe(rec).rows.find(r => r.label === "Camera").value, "Canon EOS R5");
});

test("describe explains images and PDFs that carry no metadata", () => {
  const image = M.describe(M.buildRecord({ original: { name: "screenshot.png", type: "image/png", size: 10 } }));
  assert.match(image.note, /No camera, date or location/);
  assert.ok(image.rows.some(r => r.label === "Source file"));

  const pdf = M.describe(M.buildRecord({ original: { name: "a.pdf", type: "application/pdf", size: 10 } }));
  assert.match(pdf.note, /No document information/);

  const text = M.describe(M.buildRecord({ original: { name: "a.txt", type: "text/plain", size: 10 } }));
  assert.equal(text.note, "");
});

test("describe shows the reason a file couldn't be read, with the file details", () => {
  const rec = M.buildRecord({ original: { name: "a.pdf", type: "application/pdf", size: 10 }, error: "This PDF is password protected, so only the file details were saved." });
  const { rows, note } = M.describe(rec);
  assert.match(note, /password protected/);
  assert.equal(rows.length, 3);
});

test("describe never throws on old or damaged records", () => {
  for (const bad of [undefined, null, 5, "text", [], {}, { file: null, fields: null }, { kind: "image", file: { size: "big", lastModified: {} }, fields: { gps: "here", orientation: "sideways", width: "wide" } }, { kind: "pdf", fields: { created: 12, pageCount: -3 } }]) {
    const result = M.describe(bad);
    assert.ok(Array.isArray(result.rows));
    assert.equal(typeof result.note, "string");
  }
});

test("describe shows an image's GPS only when the position is valid", () => {
  const rec = { kind: "image", file: { name: "a.jpg" }, fields: { gps: { latitude: 200, longitude: 5, altitude: 3 } } };
  const labels = M.describe(rec).rows.map(r => r.label);
  assert.ok(!labels.includes("Location") && !labels.includes("Altitude"));
});

test("fixture JPEG: exifr output normalizes to the camera, dates and position written into it", async () => {
  const exifr = require("exifr");
  const bytes = fs.readFileSync(path.join(__dirname, "fixtures", "exif-sample.jpg"));
  // exifr reads a Buffer in Node; in the browser it is given the File itself
  const rec = await M.extractMetadata(bytes, { id: "x", name: "exif-sample.jpg", type: "image/jpeg", size: bytes.length, sha256: HASH, lastModified: 1781270400000 }, { exifr });
  assert.equal(rec.error, "");
  assert.deepEqual(rec.fields, {
    dateTaken: "2026-06-12T09:30:15-04:00",
    dateModified: "2026-06-12T18:45:00",
    make: "Fixture Camera Co", model: "FC-100", lens: "Fixture Lens 4.2mm f/1.8", software: "Fixture Editor 2.1",
    description: "Fixture photo of a transmission", artist: "Alex Example", copyright: "(c) 2026 Alex Example",
    orientation: 1, width: 160, height: 120,
    gps: { latitude: 33.749, longitude: -84.388, altitude: 312 }
  });
});

test("fixture JPEG without EXIF still gets a record with the file details", async () => {
  const exifr = require("exifr");
  const bytes = fs.readFileSync(path.join(__dirname, "fixtures", "exif-sample.jpg"));
  // Drop the APP1 segment (SOI, then marker + 2-byte length + body)
  const length = bytes.readUInt16BE(4);
  const stripped = Buffer.concat([bytes.subarray(0, 2), bytes.subarray(4 + length)]);
  const rec = await M.extractMetadata(stripped, { name: "plain.jpg", type: "image/jpeg", size: stripped.length }, { exifr });
  assert.equal(rec.error, "");
  assert.deepEqual(rec.fields, {});
  assert.match(M.describe(rec).note, /No camera, date or location/);
});

test("a file that can't be parsed keeps its file details and gets a plain explanation", async () => {
  const rec = await M.extractMetadata(new Blob(["not a pdf"]), { name: "broken.pdf", type: "application/pdf", size: 9 }, {
    pdfjsLib: { getDocument: () => ({ promise: Promise.reject(new Error("Invalid PDF structure.")) }) }
  });
  assert.deepEqual(rec.fields, {});
  assert.match(rec.error, /couldn't be read \(Invalid PDF structure\.\)/);
  assert.equal(rec.file.name, "broken.pdf");

  const noLib = await M.extractMetadata(new Blob(["x"]), { name: "a.jpg", type: "image/jpeg" }, {});
  assert.match(noLib.error, /couldn't be read/);
});

test("PDF extraction passes the page count, info and XMP from pdf.js through", async () => {
  let destroyed = false;
  const pdfjsLib = {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 2,
        getMetadata: async () => ({ info: { Title: "Doc", CreationDate: "D:20260612093015-04'00'" }, metadata: { getAll: () => ({ "dc:creator": "Someone" }) } }),
        destroy: () => { destroyed = true; }
      })
    })
  };
  const rec = await M.extractMetadata(new Blob(["%PDF"]), { id: "p", name: "a.pdf", type: "application/pdf", size: 4 }, { pdfjsLib });
  assert.deepEqual(rec.fields, { title: "Doc", author: "Someone", created: "2026-06-12T09:30:15-04:00", pageCount: 2 });
  assert.equal(destroyed, true);
});

test("a password-protected PDF is explained", async () => {
  const err = Object.assign(new Error("No password given"), { name: "PasswordException" });
  const rec = await M.extractMetadata(new Blob(["x"]), { name: "locked.pdf", type: "application/pdf", size: 1 }, {
    pdfjsLib: { getDocument: () => ({ promise: Promise.reject(err) }) }
  });
  assert.match(rec.error, /password protected/);
});

test("other file types only get the file details", async () => {
  const rec = await M.extractMetadata(new Blob(["hello"]), { id: "t", name: "notes.txt", type: "text/plain", size: 5, sha256: HASH });
  assert.equal(rec.kind, "other");
  assert.deepEqual(rec.fields, {});
  assert.equal(rec.error, "");
  assert.equal(rec.file.sha256, HASH);
});

test("recordings: kindOf, the stored fields and what is shown", async () => {
  assert.equal(M.kindOf("call.mp3", ""), "audio");
  assert.equal(M.kindOf("clip", "video/mp4"), "video");
  assert.equal(M.kindOf("door-cam.MOV", "application/octet-stream"), "video");
  assert.deepEqual(M.normalizeMedia({ duration: 75.4321, width: 1920, height: 1080 }), { duration: 75.432, width: 1920, height: 1080 });
  assert.deepEqual(M.normalizeMedia({ duration: Infinity, width: 0 }), {});

  const file = { name: "voicemail.m4a", type: "audio/mp4", size: 2048, lastModified: 0 };
  const rec = await M.extractMetadata(file, null, { probeMedia: async () => ({ duration: 3725 }), sha256: "" });
  assert.equal(rec.kind, "audio");
  const shown = M.describe(rec);
  assert.deepEqual(shown.rows.find(r => r.label === "Length"), { label: "Length", value: "1:02:05" });
  assert.equal(shown.note, "");

  const video = M.describe({ kind: "video", file: { name: "a.mp4" }, fields: { duration: 5, width: 640, height: 480 } });
  assert.ok(video.rows.some(r => r.label === "Picture size" && r.value === "640 × 480 px"));
  assert.match(M.describe({ kind: "audio", file: { name: "a.wav" }, fields: {} }).note, /couldn't read the length/);
});
