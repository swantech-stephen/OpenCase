// Photo and video forensics (issue #216): warnings from a photo's metadata (dates that disagree, editing
// software, metadata that was stripped), error level analysis on pixel arrays, reverse image search links,
// and the record of a check saved on the exhibit (what was run, with which tool versions, and what it found).
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.PhotoForensics.
// The dialog that reads the file and draws the overlay is open-photo-forensics.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PhotoForensics = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const VERSION = "1";
  const EDITORS = [
    "photoshop", "lightroom", "adobe", "gimp", "snapseed", "pixelmator", "affinity", "canva", "picsart",
    "facetune", "paint.net", "photopea", "luminar", "capture one", "darktable", "rawtherapee", "acdsee",
    "corel", "paintshop", "fotor", "vsco", "photoscape", "befunky", "remini", "faceapp", "meitu", "airbrush"
  ];
  // Apps that strip metadata on upload: a photo saved from one of these usually has none
  const STRIPPERS = ["whatsapp", "facebook", "instagram", "messenger", "twitter", "telegram", "signal", "snapchat"];
  const APP_NAMES = { whatsapp: "WhatsApp", facebook: "Facebook", instagram: "Instagram", messenger: "Messenger", twitter: "X (Twitter)", telegram: "Telegram", signal: "Signal", snapchat: "Snapchat" };
  const HOUR = 3600 * 1000;

  const time = (value) => {
    if (!value) return NaN;
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : NaN;
  };

  /** The editing program named in a software tag, or "" */
  function editorOf(software) {
    const s = String(software || "").toLowerCase();
    return EDITORS.find(name => s.includes(name)) || "";
  }

  /**
   * Warnings for one photo, from its normalized metadata fields (exhibit-metadata.js) and, optionally, the
   * file's name and last-modified time. Each warning: { kind, level: "high" | "medium" | "info", text }.
   */
  function warnings(fields = {}, { fileName = "", fileModified = null } = {}) {
    const out = [];
    const f = fields || {};
    const taken = time(f.dateTaken);
    const modified = time(f.dateModified);
    if (Number.isFinite(taken) && Number.isFinite(modified) && Math.abs(modified - taken) > HOUR) {
      const days = Math.abs(modified - taken) / (24 * HOUR);
      const gap = days >= 1 ? `${Math.round(days)} day${Math.round(days) === 1 ? "" : "s"}` : `${Math.round(days * 24)} hours`;
      out.push({
        kind: "date-conflict", level: "high",
        text: `Dates disagree: taken ${f.dateTaken}, but the file was last saved ${f.dateModified} (${gap} ${modified > taken ? "later" : "earlier"}). A photo re-saved later was often opened in an editor.`
      });
    }
    const fileTime = time(fileModified);
    if (Number.isFinite(taken) && Number.isFinite(fileTime) && fileTime < taken - HOUR) {
      out.push({ kind: "date-conflict", level: "high", text: `The file's own date (${new Date(fileTime).toISOString()}) is earlier than the date the photo says it was taken (${f.dateTaken}).` });
    }
    const editor = editorOf(f.software);
    if (editor) {
      out.push({ kind: "software", level: "high", text: `Saved by editing software: "${f.software}". The image may have been changed after it was taken.` });
    } else if (f.software) {
      out.push({ kind: "software", level: "info", text: `Software tag: "${f.software}" (usually the camera or phone's own firmware).` });
    }
    const hasCamera = !!(f.make || f.model);
    if (!hasCamera && !Number.isFinite(taken)) {
      const name = String(fileName).toLowerCase();
      // The names these apps give saved files: WhatsApp "IMG-20240301-WA0003.jpg", Facebook "FB_IMG_1712345.jpg"
      const via = STRIPPERS.find(app => name.includes(app)) || (/-wa\d{3,}/.test(name) ? "whatsapp" : /^fb_img_/.test(name) ? "facebook" : "");
      out.push({
        kind: "stripped", level: "medium",
        text: `No camera or date-taken metadata. It was removed, or the image is a screenshot, an edit or a copy saved from ${via ? APP_NAMES[via] || via : "a messaging or social media app"}. Ask for the original file.`
      });
    } else if (!hasCamera) {
      out.push({ kind: "stripped", level: "info", text: "No camera make or model in the metadata." });
    } else if (!Number.isFinite(taken)) {
      out.push({ kind: "stripped", level: "medium", text: "No date-taken in the metadata, though the camera is named." });
    }
    if (!f.gps && hasCamera) out.push({ kind: "no-gps", level: "info", text: "No GPS position (location may have been off, or removed)." });
    return out;
  }

  /**
   * Error level analysis: the difference between an image and the same image re-saved as a JPEG, scaled up so
   * it can be seen. `a` and `b` are RGBA pixel arrays of the same size. Returns a new RGBA array and the mean
   * difference (0–255). Areas edited after the last save often re-compress differently and show brighter.
   */
  function elaDiff(a, b, scale = 15) {
    const n = Math.min(a.length, b.length);
    const out = new Uint8ClampedArray(n);
    let total = 0;
    for (let i = 0; i < n; i += 4) {
      const dr = Math.abs(a[i] - b[i]), dg = Math.abs(a[i + 1] - b[i + 1]), db = Math.abs(a[i + 2] - b[i + 2]);
      total += (dr + dg + db) / 3;
      out[i] = Math.min(255, dr * scale);
      out[i + 1] = Math.min(255, dg * scale);
      out[i + 2] = Math.min(255, db * scale);
      out[i + 3] = 255;
    }
    return { pixels: out, mean: n ? total / (n / 4) : 0 };
  }

  const ELA_CAVEAT = "Error level analysis is a screening aid, not proof. Bright areas re-compressed differently from the rest, which can mean an edit, but also edges, text, saturated colour or a photo already saved many times. Have an expert examine anything you rely on.";

  /** Reverse image search pages. Nothing is uploaded automatically: each opens the search site, where you add the image. */
  function searchLinks(imageUrl = "") {
    const u = imageUrl && /^https?:\/\//.test(imageUrl) ? encodeURIComponent(imageUrl) : "";
    return [
      { name: "Google Lens", url: u ? `https://lens.google.com/uploadbyurl?url=${u}` : "https://lens.google.com/" },
      { name: "Bing Visual Search", url: u ? `https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${u}` : "https://www.bing.com/visualsearch" },
      { name: "TinEye", url: u ? `https://tineye.com/search?url=${u}` : "https://tineye.com/" },
      { name: "Yandex Images", url: u ? `https://yandex.com/images/search?rpt=imageview&url=${u}` : "https://yandex.com/images/" }
    ];
  }

  /** "Frame at 1:05 of clip.mp4" */
  function frameCaption(seconds, fileName) {
    const t = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, "0");
    const stamp = h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
    return `Frame at ${stamp} of ${fileName || "the recording"}`;
  }

  /**
   * Saves a check on the exhibit: ex.forensics gets { at, page, file, sha256, warnings, ela, versions }.
   * A second check of the same page replaces the first. Returns the record.
   */
  function record(exhibit, { page = 0, file = "", sha256 = "", warnings: found = [], ela = null, versions = {}, at = new Date().toISOString() } = {}) {
    if (!exhibit || typeof exhibit !== "object") return null;
    const entry = {
      at, page, file, sha256,
      warnings: found.map(w => ({ kind: w.kind, level: w.level, text: w.text })),
      ela: ela ? { quality: ela.quality, mean: Math.round(ela.mean * 100) / 100 } : null,
      versions: { opencase: VERSION, ...versions }
    };
    exhibit.forensics = (Array.isArray(exhibit.forensics) ? exhibit.forensics : []).filter(r => r.page !== page);
    exhibit.forensics.push(entry);
    return entry;
  }

  /** Plain-text report of the saved checks, for printing or attaching to a declaration */
  function report(exhibit, label = "Exhibit") {
    const rows = Array.isArray(exhibit?.forensics) ? exhibit.forensics : [];
    if (!rows.length) return "";
    return rows.map(r => [
      `${label}, Pg ${r.page + 1}${r.file ? ` (${r.file})` : ""}: checked ${r.at}`,
      r.sha256 ? `SHA-256: ${r.sha256}` : "",
      ...(r.warnings.length ? r.warnings.map(w => `- [${w.level}] ${w.text}`) : ["- No warnings."]),
      r.ela ? `Error level analysis at JPEG quality ${r.ela.quality}: mean difference ${r.ela.mean}` : "",
      `Tools: ${Object.entries(r.versions).map(([k, v]) => `${k} ${v}`).join(", ")}`
    ].filter(Boolean).join("\n")).join("\n\n");
  }

  return { VERSION, EDITORS, editorOf, warnings, elaDiff, ELA_CAVEAT, searchLinks, frameCaption, record, report };
});
