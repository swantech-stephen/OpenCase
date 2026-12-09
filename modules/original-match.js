// Attaching originals to exhibits uploaded before originals were kept (issue #116). Pure logic shared by the
// browser and the tests: which exhibits lack an original, whether a file fits an exhibit, and matching many files
// to exhibits at once by SHA-256 and file name.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OriginalMatch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const caseDocs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => String(v == null ? "" : v);
  const isHash = h => /^[0-9a-f]{64}$/i.test(str(h));
  const baseName = name => str(name).replace(/\s*\(Pg \d+\)\s*$/i, "").trim().toLowerCase();
  const stem = name => baseName(name).replace(/\.[a-z0-9]{1,8}$/i, "");

  const hasOriginal = ex => (ex.pages || []).some(p => p && p.original && p.original.id);

  /** What we know about an exhibit that could identify its original: file names, hashes and its page count */
  function describe(ex, index) {
    const names = new Set();
    const hashes = new Set();
    (ex.pages || []).forEach(p => { if (p && p.sourceFile) names.add(baseName(p.sourceFile)); });
    if (ex.sourceFile) names.add(baseName(ex.sourceFile));
    (Array.isArray(ex.metadata) ? ex.metadata : ex.metadata ? [ex.metadata] : []).forEach(m => {
      if (m && m.file) {
        if (m.file.name) names.add(baseName(m.file.name));
        if (isHash(m.file.sha256)) hashes.add(m.file.sha256.toLowerCase());
      }
    });
    names.delete("");
    return { index, label: str(ex.id) || `Exhibit ${index + 1}`, names: [...names], hashes: [...hashes], pages: (ex.pages || []).length };
  }

  /** The exhibits without a stored original, described */
  function needing(caseData) {
    return caseDocs().exhibits(caseData).map((ex, i) => (hasOriginal(ex) ? null : describe(ex, i))).filter(Boolean);
  }

  /**
   * How well a file ({ name, sha256, pageCount }) fits an exhibit. { fits, how, problems }: how is "hash", "name"
   * or "" (no evidence either way); problems lists what doesn't match (a different hash, a different page count).
   */
  function check(info, file) {
    const problems = [];
    const sha = isHash(file.sha256) ? file.sha256.toLowerCase() : "";
    let how = "";
    if (sha && info.hashes.length) {
      if (info.hashes.includes(sha)) how = "hash";
      else problems.push("its SHA-256 differs from the one recorded when the exhibit was uploaded");
    }
    if (!how && info.names.some(n => n === baseName(file.name) || stem(file.name) === n.replace(/\.[a-z0-9]{1,8}$/i, ""))) how = "name";
    if (Number.isInteger(file.pageCount) && file.pageCount > 0 && info.pages && file.pageCount !== info.pages) {
      problems.push(`it has ${file.pageCount} page${file.pageCount === 1 ? "" : "s"} and the exhibit has ${info.pages}`);
    }
    return { fits: !problems.length, how, problems };
  }

  /**
   * Matches files to exhibits without originals: by hash first, then by file name; each exhibit and file used once.
   * Returns [{ file, exhibit (index) | null, label, how, problems }] in the order of `files`.
   */
  function matchFiles(caseData, files) {
    const open = needing(caseData);
    const taken = new Set();
    const out = files.map(file => ({ file, exhibit: null, label: "", how: "", problems: [] }));
    for (const pass of ["hash", "name"]) {
      out.forEach(row => {
        if (row.exhibit != null) return;
        const hit = open.find(info => !taken.has(info.index) && check(info, row.file).how === pass);
        if (!hit) return;
        const c = check(hit, row.file);
        taken.add(hit.index);
        Object.assign(row, { exhibit: hit.index, label: hit.label, how: pass, problems: c.problems });
      });
    }
    return out;
  }

  return { needing, describe, check, matchFiles, hasOriginal };
});
