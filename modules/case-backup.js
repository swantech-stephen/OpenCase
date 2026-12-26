// Shared module: CaseBackup (issue #177)
// A full backup of a case as one zip: the case itself (case.json, page images included), every original file kept
// on the server (originals/<id>/<file name>) and a manifest with each original's SHA-256, so the whole case can be
// moved to another server or restored after losing data/. Pure logic: the browser fetches, zips and uploads
// (case-backup-io.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseBackup = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FORMAT = "opencase-backup";
  const VERSION = 1;
  const CASE_FILE = "case.json";
  const MANIFEST_FILE = "manifest.json";

  const safeName = name => String(name || "file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 150) || "file";

  /** Every page of every document, in the case's document lists. */
  function pagesOf(caseData) {
    const out = [];
    const lists = [caseData?.documents, caseData?.exhibits, caseData?.discoveryFiles, caseData?.answer && [caseData.answer]];
    const seen = new Set();
    lists.forEach(list => (Array.isArray(list) ? list : []).forEach(doc => {
      if (!doc || seen.has(doc)) return;
      seen.add(doc);
      (doc.pages || []).forEach(page => { if (page) out.push(page); });
    }));
    return out;
  }

  /** The originals the case refers to, once each: [{ id, name, type, size, sha256, lastModified }]. */
  function originalsOf(caseData) {
    const found = new Map();
    pagesOf(caseData).forEach(page => {
      const o = page.original;
      if (o && o.id && !found.has(o.id)) found.set(o.id, o);
    });
    return [...found.values()];
  }

  const pathOf = original => `originals/${safeName(original.id)}/${safeName(original.name)}`;

  /**
   * The manifest. `included` maps an original id to { size, sha256 } for the files that made it into the zip;
   * originals the server no longer had are listed as missing.
   */
  function manifest(caseData, included, extra) {
    const originals = originalsOf(caseData).map(o => {
      const got = included && included.get ? included.get(o.id) : null;
      return got
        ? { id: o.id, name: o.name || "", type: o.type || "", lastModified: o.lastModified || null, size: got.size, sha256: got.sha256, path: pathOf(o) }
        : { id: o.id, name: o.name || "", missing: true };
    });
    return Object.assign({
      format: FORMAT,
      version: VERSION,
      createdAt: new Date().toISOString(),
      caseHash: caseData?.caseHash || null,
      title: caseData?.caseInfo?.caseTitle || caseData?.caseInfo?.title || "",
      originals
    }, extra || {});
  }

  /** Throws unless `m` is a manifest this version can restore. */
  function check(m) {
    if (!m || m.format !== FORMAT) throw new Error("That zip isn't a SuperSuit backup (no manifest.json).");
    if (!(m.version >= 1) || m.version > VERSION) throw new Error(`This backup is from a newer SuperSuit (format ${m.version}). Update SuperSuit to restore it.`);
    return m;
  }

  /**
   * Point the case at the originals as they were re-uploaded: `idMap` maps an old original id to the new record
   * (or to null when it couldn't be restored, which removes the link). Returns how many page links changed.
   */
  function remap(caseData, idMap) {
    let changed = 0;
    pagesOf(caseData).forEach(page => {
      const o = page.original;
      if (!o || !o.id || !idMap.has(o.id)) return;
      const next = idMap.get(o.id);
      if (next) page.original = Object.assign({}, o, next);
      else delete page.original;
      changed++;
    });
    return changed;
  }

  const fileName = (caseData, date) => {
    const info = caseData?.caseInfo || {};
    const base = String(info.caseNumber || info.caseTitle || "case").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "case";
    return `${base}-backup-${(d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10))(date || new Date())}.opencase.zip`;
  };

  return { FORMAT, VERSION, CASE_FILE, MANIFEST_FILE, originalsOf, pathOf, manifest, check, remap, fileName, safeName };
});
