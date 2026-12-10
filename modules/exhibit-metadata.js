// File metadata for exhibits: reads it from the original upload and turns it into plain labelled rows.
//
// A metadata record is stored on the exhibit (exhibit.metadata is a list of them, one per original file):
//   { originalId, kind: "image" | "pdf" | "audio" | "video" | "other",
//     file:   { name, type, size, lastModified (ISO text), sha256 },
//     fields: { ...what was embedded in the file, see normalizeImage and normalizePdf },
//     error:  "" or a short reason the embedded metadata couldn't be read,
//     extractedAt: ISO text }
//
// Everything here is plain data in, plain data out, so a malformed or old record never throws.
// Dates are kept as ISO text exactly as the file gave them (a camera's local time stays local) and are
// formatted by hand, so what is shown never depends on the viewer's time zone.
//
// Dual-format: require()d in tests, imported as a module in the browser (sets window.ExhibitMetadata). Reading a file needs
// exifr (images) and pdf.js (PDFs) to be loaded as globals, and probeMediaFile (process-media-file.js) for
// recordings; see extractMetadata.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitMetadata = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // The page's global scope in a browser: where exifr and pdf.js put themselves
  const globals = typeof self !== "undefined" ? self : globalThis;
  const MAX_TEXT = 400;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "tif", "tiff", "heic", "heif", "avif", "bmp"];
  // Kept in step with media-exhibit.js, which decides what is imported as a recording
  const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "weba", "amr", "aif", "aiff", "wma"];
  const VIDEO_EXTENSIONS = ["mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi", "3gp", "wmv", "mpg", "mpeg"];

  const ORIENTATIONS = {
    1: "Normal",
    2: "Mirrored",
    3: "Upside down",
    4: "Flipped vertically",
    5: "Mirrored, turned left",
    6: "Turned right (90° clockwise)",
    7: "Mirrored, turned right",
    8: "Turned left (90° counterclockwise)"
  };

  // --- Cleaning -----------------------------------------------------------------------------

  /** Text from a value that might be a string, a number, or XMP's { value } / [ ... ] wrappers; "" for anything else */
  function textOf(value, depth = 0) {
    if (value == null || depth > 3) return "";
    if (typeof value === "string") {
      return value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    }
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (Array.isArray(value)) {
      const parts = value.map(v => textOf(v, depth + 1)).filter(Boolean);
      return parts.join(", ").slice(0, MAX_TEXT);
    }
    if (typeof value === "object") {
      if ("value" in value) return textOf(value.value, depth + 1);
      if ("x-default" in value) return textOf(value["x-default"], depth + 1);
    }
    return "";
  }

  function finiteNumber(value) {
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) ? n : null;
  }

  function positiveInt(value) {
    const n = finiteNumber(value);
    return n !== null && n > 0 && n < 1e7 ? Math.round(n) : null;
  }

  /** First non-empty text among several candidates */
  function firstText(...values) {
    for (const v of values) {
      const t = textOf(v);
      if (t) return t;
    }
    return "";
  }

  function validSha256(value) {
    return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value.trim()) ? value.trim().toLowerCase() : "";
  }

  // --- Dates --------------------------------------------------------------------------------

  const pad = n => String(n).padStart(2, "0");

  function validDateParts(y, mo, d, h, mi, s) {
    if (!(y >= 1 && y <= 9999)) return false;
    if (mo !== undefined && !(mo >= 1 && mo <= 12)) return false;
    if (d !== undefined) {
      if (!(d >= 1 && d <= 31)) return false;
      if (mo !== undefined && d > new Date(Date.UTC(2000 + (y % 400), mo, 0)).getUTCDate()) return false;
    }
    if (h !== undefined && !(h >= 0 && h <= 23)) return false;
    if (mi !== undefined && !(mi >= 0 && mi <= 59)) return false;
    if (s !== undefined && !(s >= 0 && s <= 60)) return false;
    return true;
  }

  /** "+0530", "-04:00", "+05'30'", "-04", "Z" -> "+05:30", "-04:00", "Z"; "" if it isn't an offset */
  function normalizeOffset(text) {
    if (typeof text !== "string") return "";
    const t = text.trim();
    if (/^z$/i.test(t)) return "Z";
    const m = /^([+-])(\d{2})(?:['’:]?(\d{2})['’]?)?$/.exec(t);
    if (!m || Number(m[2]) > 14 || Number(m[3] || 0) > 59) return "";
    return `${m[1]}${m[2]}:${m[3] || "00"}`;
  }

  /** Builds ISO text from the parts that are known, stopping at the first missing one */
  function composeDate(y, mo, d, h, mi, s, offset) {
    if (!validDateParts(y, mo, d, h, mi, s)) return "";
    let out = String(y).padStart(4, "0");
    if (mo === undefined) return out;
    out += `-${pad(mo)}`;
    if (d === undefined) return out;
    out += `-${pad(d)}`;
    if (h === undefined || mi === undefined) return out;
    out += `T${pad(h)}:${pad(mi)}:${pad(s || 0)}`;
    return out + (offset || "");
  }

  const num = text => (text === undefined || text === "" ? undefined : Number(text));

  /**
   * ISO text from an EXIF ("2026:06:12 09:30:15"), XMP ("2026-06-12T09:30:15-04:00") or similar date.
   * "offset" is a separate EXIF offset tag when the file has one. "" for anything that isn't a real date,
   * which includes the all-zero dates some cameras write.
   */
  function parseDate(value, offset) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
    if (typeof value !== "string") return "";
    const m = /^\s*(\d{4})(?:[:\-/](\d{2})(?:[:\-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:[.,]\d+)?)?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?\s*$/i.exec(value);
    if (!m) return "";
    const zone = normalizeOffset(m[7]) || normalizeOffset(offset);
    return composeDate(num(m[1]), num(m[2]), num(m[3]), num(m[4]), num(m[5]), num(m[6]), zone);
  }

  /** PDF dates look like D:20260612093015-04'00' (every part after the year is optional) */
  function parsePdfDate(value) {
    if (typeof value !== "string") return "";
    const m = /^\s*(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?\s*(Z|[+-]\d{2}(?:['’]?\d{2}['’]?)?)?\s*$/i.exec(value);
    if (!m) return parseDate(value);
    return composeDate(num(m[1]), num(m[2]), num(m[3]), num(m[4]), num(m[5]), num(m[6]), normalizeOffset(m[7]));
  }

  /** Epoch milliseconds (File.lastModified) or ISO text -> ISO text in UTC; "" if it isn't a usable time */
  function toIsoUtc(value) {
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value <= 0) return "";
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? "" : d.toISOString().replace(/\.\d{3}Z$/, "Z");
    }
    return parseDate(value);
  }

  /**
   * "Jun 12, 2026, 9:30:15 AM (UTC-04:00)" from ISO text. Shorter dates stay short ("Jun 2026").
   * A time without a zone is shown as written, with no zone, since the file doesn't say.
   */
  function formatDate(iso) {
    const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})?)?)?)?$/.exec(typeof iso === "string" ? iso : "");
    if (!m) return "";
    const [, y, mo, d, h, mi, s, zone] = m;
    if (!mo) return y;
    if (!d) return `${MONTHS[Number(mo) - 1]} ${y}`;
    const day = `${MONTHS[Number(mo) - 1]} ${Number(d)}, ${y}`;
    if (h === undefined) return day;
    const hour12 = Number(h) % 12 || 12;
    const time = `${hour12}:${mi}:${s} ${Number(h) < 12 ? "AM" : "PM"}`;
    const label = zone ? ` (${zone === "Z" ? "UTC" : `UTC${zone}`})` : "";
    return `${day}, ${time}${label}`;
  }

  // --- GPS ----------------------------------------------------------------------------------

  /** Degrees as a number, or as [degrees, minutes, seconds]; negative for S and W. null if unusable */
  function toDecimalDegrees(value, ref, limit) {
    let deg = null;
    if (Array.isArray(value)) {
      const parts = value.map(finiteNumber);
      if (parts.length === 0 || parts.length > 3 || parts.some(p => p === null)) return null;
      deg = Math.abs(parts[0]) + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
      if (parts[0] < 0) deg = -deg;
    } else {
      deg = finiteNumber(value);
    }
    if (deg === null || Math.abs(deg) > limit) return null;
    const r = typeof ref === "string" ? ref.trim().toUpperCase() : "";
    if ((r === "S" || r === "W") && deg > 0) deg = -deg;
    return deg;
  }

  /** { latitude, longitude, altitude? } from exifr's output, or null when the file has no real position */
  function normalizeGps(raw) {
    if (!raw || typeof raw !== "object") return null;
    const latitude = raw.latitude !== undefined ? toDecimalDegrees(raw.latitude, "", 90) : toDecimalDegrees(raw.GPSLatitude, raw.GPSLatitudeRef, 90);
    const longitude = raw.longitude !== undefined ? toDecimalDegrees(raw.longitude, "", 180) : toDecimalDegrees(raw.GPSLongitude, raw.GPSLongitudeRef, 180);
    if (latitude === null || longitude === null) return null;
    // Cameras without a fix often write 0, 0
    if (latitude === 0 && longitude === 0) return null;
    const gps = { latitude: round(latitude, 6), longitude: round(longitude, 6) };
    let altitude = finiteNumber(raw.GPSAltitude);
    if (altitude !== null) {
      const ref = Array.isArray(raw.GPSAltitudeRef) || ArrayBuffer.isView(raw.GPSAltitudeRef) ? raw.GPSAltitudeRef[0] : raw.GPSAltitudeRef;
      if (ref === 1 && altitude > 0) altitude = -altitude;
      if (Math.abs(altitude) < 100000) gps.altitude = round(altitude, 1);
    }
    return gps;
  }

  function round(n, places) {
    const f = 10 ** places;
    return Math.round(n * f) / f;
  }

  /** "33.74900° N, 84.38800° W" */
  function formatCoordinates(latitude, longitude) {
    const lat = finiteNumber(latitude);
    const lon = finiteNumber(longitude);
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return "";
    return `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(5)}° ${lon < 0 ? "W" : "E"}`;
  }

  // --- Normalizing what the libraries return ------------------------------------------------

  /** Case-insensitive lookup in a plain object (XMP names vary: "dc:title", "title", "Title") */
  function lookup(obj, ...names) {
    if (!obj || typeof obj !== "object") return undefined;
    const lower = new Map(Object.keys(obj).map(k => [k.toLowerCase(), k]));
    for (const name of names) {
      const key = lower.get(name.toLowerCase());
      if (key !== undefined && obj[key] != null && obj[key] !== "") return obj[key];
    }
    return undefined;
  }

  /**
   * Camera and picture details from exifr's merged output (reviveValues off, so dates are still text).
   * Only fields that have a usable value are present.
   */
  function normalizeImage(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    const put = (key, value) => { if (value !== "" && value !== null && value !== undefined) out[key] = value; };

    put("dateTaken", parseDate(lookup(raw, "DateTimeOriginal"), raw.OffsetTimeOriginal)
      || parseDate(lookup(raw, "CreateDate", "DateTimeDigitized"), raw.OffsetTimeDigitized)
      || parseDate(lookup(raw, "DateCreated", "xmp:CreateDate")));
    put("dateModified", parseDate(lookup(raw, "ModifyDate", "DateTime"), raw.OffsetTime));
    put("make", firstText(raw.Make));
    put("model", firstText(raw.Model));
    put("lens", firstText(raw.LensModel, raw.Lens));
    put("software", firstText(raw.Software, lookup(raw, "CreatorTool")));
    put("title", firstText(lookup(raw, "title", "dc:title")));
    put("description", firstText(raw.ImageDescription, lookup(raw, "description", "dc:description")));
    put("artist", firstText(raw.Artist, lookup(raw, "creator", "dc:creator")));
    put("copyright", firstText(raw.Copyright, lookup(raw, "rights", "dc:rights")));

    const orientation = finiteNumber(raw.Orientation);
    if (orientation !== null && ORIENTATIONS[orientation]) put("orientation", orientation);

    const width = positiveInt(lookup(raw, "ExifImageWidth", "PixelXDimension", "ImageWidth"));
    const height = positiveInt(lookup(raw, "ExifImageHeight", "PixelYDimension", "ImageHeight"));
    if (width && height) {
      out.width = width;
      out.height = height;
    }

    const gps = normalizeGps(raw);
    if (gps) out.gps = gps;
    return out;
  }

  /**
   * Document details from pdf.js: its info dictionary, the XMP metadata (as a plain { name: value } object,
   * from Metadata.getAll()) and the page count. XMP only fills in what the info dictionary leaves out.
   */
  function normalizePdf({ info, xmp, numPages } = {}) {
    const out = {};
    const i = info && typeof info === "object" ? info : {};
    const x = xmp && typeof xmp === "object" ? xmp : {};
    const put = (key, value) => { if (value !== "" && value !== null && value !== undefined) out[key] = value; };

    put("title", firstText(i.Title, lookup(x, "dc:title")));
    put("author", firstText(i.Author, lookup(x, "dc:creator")));
    put("subject", firstText(i.Subject, lookup(x, "dc:description")));
    put("keywords", firstText(i.Keywords, lookup(x, "pdf:keywords")));
    put("creator", firstText(i.Creator, lookup(x, "xmp:creatortool")));
    put("producer", firstText(i.Producer, lookup(x, "pdf:producer")));
    put("created", parsePdfDate(i.CreationDate) || parsePdfDate(lookup(x, "xmp:createdate")));
    put("modified", parsePdfDate(i.ModDate) || parsePdfDate(lookup(x, "xmp:modifydate")));
    put("pdfVersion", firstText(i.PDFFormatVersion));
    put("pageCount", positiveInt(numPages));
    return out;
  }

  // --- Records ------------------------------------------------------------------------------

  /** "image", "pdf", "audio", "video" or "other" from the file name and MIME type */
  function kindOf(name, type) {
    const mime = typeof type === "string" ? type.toLowerCase() : "";
    const ext = typeof name === "string" && name.includes(".") ? name.split(".").pop().toLowerCase() : "";
    if (mime === "application/pdf" || ext === "pdf") return "pdf";
    if (ext === "eml" || ext === "msg" || mime === "message/rfc822" || mime === "application/vnd.ms-outlook") return "email";
    if (mime.startsWith("image/") || IMAGE_EXTENSIONS.includes(ext)) return "image";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    if (VIDEO_EXTENSIONS.includes(ext)) return "video";
    if (AUDIO_EXTENSIONS.includes(ext)) return "audio";
    return "other";
  }

  /**
   * The record stored on the exhibit. "original" is the reference the server returned for the stored file
   * ({ id, name, type, size, sha256, lastModified }); "fields" is the output of normalizeImage or normalizePdf.
   */
  function buildRecord({ original, fields, error, now } = {}) {
    const o = original && typeof original === "object" ? original : {};
    const size = finiteNumber(o.size);
    const name = firstText(o.name) || "Unnamed file";
    const type = firstText(o.type);
    return {
      originalId: typeof o.id === "string" ? o.id : "",
      kind: kindOf(name, type),
      file: {
        name,
        type,
        size: size !== null && size >= 0 ? size : null,
        lastModified: toIsoUtc(o.lastModified),
        sha256: validSha256(o.sha256)
      },
      fields: fields && typeof fields === "object" ? fields : {},
      error: firstText(error),
      extractedAt: (now instanceof Date ? now : new Date()).toISOString()
    };
  }

  // --- Display ------------------------------------------------------------------------------

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  /** 75 -> "1:15", 3725 -> "1:02:05" */
  function formatLength(seconds) {
    if (seconds === null || seconds < 0) return "";
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }

  /** Length and picture size of a recording, from probeMediaFile's result */
  function normalizeMedia(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const out = {};
    const duration = finiteNumber(r.duration);
    if (duration !== null && duration >= 0) out.duration = Math.round(duration * 1000) / 1000;
    const width = positiveInt(r.width);
    const height = positiveInt(r.height);
    if (width && height) { out.width = width; out.height = height; }
    return out;
  }

  function cameraText(make, model) {
    if (make && model) return model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
    return make || model || "";
  }

  /**
   * What to show for a stored record, however old or damaged it is:
   *   { rows: [{ label, value, mono? }], note: "" }
   * "note" explains a missing or unreadable part (for example a PDF that needs a password).
   */
  function describe(record) {
    const rec = record && typeof record === "object" ? record : {};
    const file = rec.file && typeof rec.file === "object" ? rec.file : {};
    const f = rec.fields && typeof rec.fields === "object" ? rec.fields : {};
    const kind = ["image", "pdf", "audio", "video", "email"].includes(rec.kind) ? rec.kind : "other";
    const rows = [];
    const add = (label, value, extra) => {
      const text = typeof value === "string" ? value : "";
      if (text) rows.push({ label, value: text, ...extra });
    };

    add("Source file", textOf(file.name));
    add("Type", textOf(file.type));
    const size = finiteNumber(file.size);
    add("Size", size !== null && size >= 0 ? `${formatSize(size)} (${size.toLocaleString("en-US")} bytes)` : "");
    add("File modified", formatDate(toIsoUtc(file.lastModified)));
    add("SHA-256", validSha256(file.sha256), { mono: true });

    if (kind === "image") {
      add("Date taken", formatDate(parseDate(f.dateTaken)));
      add("Camera", cameraText(textOf(f.make), textOf(f.model)));
      add("Lens", textOf(f.lens));
      add("Software", textOf(f.software));
      const orientation = finiteNumber(f.orientation);
      add("Orientation", orientation !== null ? ORIENTATIONS[orientation] || "" : "");
      const width = positiveInt(f.width);
      const height = positiveInt(f.height);
      add("Dimensions", width && height ? `${width} × ${height} px` : "");
      if (f.gps && typeof f.gps === "object") {
        add("Location", formatCoordinates(f.gps.latitude, f.gps.longitude));
        const altitude = finiteNumber(f.gps.altitude);
        if (altitude !== null && formatCoordinates(f.gps.latitude, f.gps.longitude)) add("Altitude", `${altitude} m`);
      }
      add("Title", textOf(f.title));
      add("Description", textOf(f.description));
      add("Artist", textOf(f.artist));
      add("Copyright", textOf(f.copyright));
      add("Last edited", formatDate(parseDate(f.dateModified)));
    } else if (kind === "pdf") {
      add("Title", textOf(f.title));
      add("Author", textOf(f.author));
      add("Subject", textOf(f.subject));
      add("Keywords", textOf(f.keywords));
      add("Created with", textOf(f.creator));
      add("PDF producer", textOf(f.producer));
      add("Created", formatDate(parsePdfDate(f.created) || parseDate(f.created)));
      add("Modified", formatDate(parsePdfDate(f.modified) || parseDate(f.modified)));
      const pages = positiveInt(f.pageCount);
      add("Pages", pages ? String(pages) : "");
      add("PDF version", textOf(f.pdfVersion));
    } else if (kind === "email") {
      add("From", textOf(f.from));
      add("To", textOf(f.to));
      add("Cc", textOf(f.cc));
      add("Sent", formatDate(parseDate(f.created)));
      add("Subject", textOf(f.subject));
      const n = finiteNumber(f.attachmentCount);
      add("Attachments", n ? String(n) : "");
    } else if (kind === "audio" || kind === "video") {
      add("Length", formatLength(finiteNumber(f.duration)));
      const width = positiveInt(f.width);
      const height = positiveInt(f.height);
      if (kind === "video") add("Picture size", width && height ? `${width} × ${height} px` : "");
    }

    const embedded = rows.length - rows.filter(r => ["Source file", "Type", "Size", "File modified", "SHA-256"].includes(r.label)).length;
    let note = textOf(rec.error);
    if (!note && embedded === 0 && kind === "image") note = "No camera, date or location information is embedded in this image.";
    if (!note && embedded === 0 && kind === "pdf") note = "No document information is embedded in this PDF.";
    if (!note && embedded === 0 && (kind === "audio" || kind === "video")) note = "This browser couldn't read the length of this recording.";
    return { rows, note };
  }

  // --- Reading a file in the browser --------------------------------------------------------

  const EXIFR_OPTIONS = {
    tiff: true, exif: true, gps: true, xmp: true, ifd0: true, ifd1: false, interop: false, icc: false, iptc: false,
    mergeOutput: true, translateKeys: true, translateValues: false, reviveValues: false, sanitize: true, silentErrors: true
  };

  async function readImageFields(file, exifr) {
    if (!exifr) throw new Error("the image reader isn't loaded");
    const raw = (await exifr.parse(file, EXIFR_OPTIONS)) || {};
    // exifr's gps() is the most forgiving about odd position tags
    if (raw.latitude === undefined && typeof exifr.gps === "function") {
      const gps = await exifr.gps(file).catch(() => null);
      if (gps) Object.assign(raw, gps);
    }
    return normalizeImage(raw);
  }

  async function readPdfFields(file, pdfjsLib) {
    if (!pdfjsLib) throw new Error("the PDF reader isn't loaded");
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data }).promise;
    try {
      const meta = await pdf.getMetadata().catch(() => ({}));
      let xmp = {};
      try { xmp = meta?.metadata?.getAll?.() || {}; } catch (_) { /* unreadable XMP: the info dictionary is enough */ }
      return normalizePdf({ info: meta?.info, xmp, numPages: pdf.numPages });
    } finally {
      pdf.destroy?.();
    }
  }

  function readErrorText(err) {
    if (err && err.name === "PasswordException") return "This PDF is password protected, so only the file details were saved.";
    const reason = textOf(err && err.message).slice(0, 120);
    return `The embedded metadata couldn't be read${reason ? ` (${reason})` : ""}. Only the file details were saved.`;
  }

  /**
   * Reads the metadata from the untouched file (a File or Blob). "original" is the server's reference to the
   * stored copy; "lib" can supply { exifr, pdfjsLib, probeMedia } instead of the page's globals. Always resolves with a
   * record: a file that can't be read still gets its name, type, size, dates and hash.
   */
  async function extractMetadata(file, original, lib = {}) {
    const ref = {
      id: original?.id,
      name: original?.name ?? file?.name,
      type: original?.type ?? file?.type,
      size: original?.size ?? file?.size,
      sha256: original?.sha256 ?? lib.sha256,
      lastModified: original?.lastModified ?? file?.lastModified
    };
    const kind = kindOf(ref.name, ref.type);
    let fields = {};
    let error = "";
    try {
      if (kind === "image") fields = await readImageFields(file, lib.exifr || globals.exifr);
      else if (kind === "pdf") fields = await readPdfFields(file, lib.pdfjsLib || globals.pdfjsLib);
      else if (kind === "email") {
        const E = lib.EmailFiles || globals.EmailFiles;
        if (E && file && file.arrayBuffer) fields = E.metadataFields(E.parse(ref.name, new Uint8Array(await file.arrayBuffer())));
      }
      else if (kind === "audio" || kind === "video") {
        const probe = lib.probeMedia || globals.probeMediaFile;
        if (probe) fields = normalizeMedia(await probe(file));
      }
    } catch (err) {
      error = readErrorText(err);
    }
    return buildRecord({ original: ref, fields, error });
  }

  return {
    kindOf, textOf, parseDate, parsePdfDate, toIsoUtc, formatDate, formatCoordinates, normalizeGps,
    normalizeImage, normalizePdf, normalizeMedia, buildRecord, describe, extractMetadata, ORIENTATIONS
  };
});
