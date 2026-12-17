// Exhibit concordance (issue #596): one row per document with every number it goes by: our exhibit number, the
// trial exhibit number, the Bates range we stamped or they stamped, and the names a person gives it elsewhere
// (Exhibit 4 to the complaint, Defendant's Exhibit B to their motion, Deposition Exhibit 7). Copies of one document
// (the same file, or the same text) share a row. Pure logic shared by the browser and the tests.
//
//   ex.aliases = [{ role, label, where }]       a name the document goes by somewhere else
//   Concordance.rows(caseData)                  -> [{ keys, ours, trial, bates, theirBates, aliases, description }]
//   Concordance.lookup(caseData, "their Ex. B") -> the rows that go by that name, best first
//   Concordance.addAlias(caseData, exhibitRef, { role, label, where }) / removeAlias(...)
//   Concordance.html(caseData)                  -> the printable table
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Concordance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const trial = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const exportApi = () => (isNode ? require("./production-export") : self.ProductionExport);
  const theirs = () => (isNode ? require("./their-production") : self.TheirProduction);
  const dupes = () => (isNode ? require("./duplicate-files") : self.DuplicateFiles);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const ROLES = {
    complaint: "Complaint exhibit",
    motion: "Motion or brief exhibit",
    theirs: "Their exhibit",
    depo: "Deposition exhibit",
    other: "Other"
  };
  const roleOf = r => (Object.prototype.hasOwnProperty.call(ROLES, str(r)) ? str(r) : "other");

  /** "Exhibit B", "Ex. B", "Exh B", "B" all flatten to "b"; "Def. Ex. 12" to "12" */
  function norm(label) {
    return str(label).toLowerCase().replace(/['’]s\b/g, "")
      .replace(/\b(?:plaintiff|plaintiffs|plaintiff's|defendant|defendants|defendant's|def|defs|pl|pltf|their|our|the|my|trial|deposition|depo|dep)\b\.?/g, " ")
      .replace(/\b(?:exhibit|exhibits|exh|ex|no|number)\b\.?/g, " ")
      .replace(/[^a-z0-9-]+/g, " ").replace(/\s+/g, " ").trim();
  }

  /** Which side a lookup is about: "theirs" for "their / defendant's / def", "ours" for "our / my / plaintiff's", else "" */
  function sideOf(query) {
    const q = str(query).toLowerCase();
    if (/\b(?:their|theirs|defendant'?s?|def\.?|defs\.?|opposing|other side'?s?)\b/.test(q)) return "theirs";
    if (/\b(?:our|ours|my|plaintiff'?s?|pl\.?|pltf\.?)\b/.test(q)) return "ours";
    return "";
  }

  function findExhibit(caseData, ref) {
    const exhibits = docs().exhibits(caseData) || [];
    const r = str(ref).trim();
    if (!r) return null;
    if (/^\d+$/.test(r) && exhibits[Number(r) - 1]) return exhibits[Number(r) - 1];
    const low = r.toLowerCase();
    return exhibits.find(ex => exportApi().keyOf(ex) === r)
      || exhibits.find(ex => str(ex.id).toLowerCase() === low)
      || exhibits.find(ex => norm(ex.id) && norm(ex.id) === norm(r))
      || null;
  }

  function rows(caseData) {
    const exhibits = docs().exhibits(caseData) || [];
    if (!exhibits.length) return [];
    const plan = new Map(exportApi().plan(caseData).map(e => [exportApi().keyOf(e.ex), e]));
    // Copies of one document share a row: union the exhibits the duplicate finder groups together
    const parent = exhibits.map((_, i) => i);
    const top = i => (parent[i] === i ? i : (parent[i] = top(parent[i])));
    try {
      dupes().groups(caseData).forEach(g => {
        const idx = g.docs.filter(d => d.kind === "exhibit").map(d => d.index);
        idx.slice(1).forEach(i => { parent[top(i)] = top(idx[0]); });
      });
    } catch (_) { /* a case without the duplicate finder's data still lists every exhibit */ }
    // Our Bates numbers are for what we produce; a document they produced keeps the numbers they stamped
    const produced = new Set((Array.isArray(caseData.theirProductions) ? caseData.theirProductions : []).flatMap(p => (p && p.keys) || []));
    const byRoot = new Map();
    exhibits.forEach((ex, i) => {
      const root = top(i);
      if (!byRoot.has(root)) byRoot.set(root, { keys: [], ours: [], trial: [], bates: [], theirBates: [], aliases: [], description: "", indexes: [] });
      const row = byRoot.get(root);
      const key = exportApi().keyOf(ex);
      row.keys.push(key);
      row.indexes.push(i);
      row.ours.push(str(ex.id) || `Exhibit ${i + 1}`);
      const t = trial().labelOf(caseData, ex);
      if (t) row.trial.push(t);
      const p = produced.has(key) ? {} : plan.get(key) || {};
      const bs = produced.has(key) ? "" : str(ex.batesStart || p.batesStart), be = str(ex.batesEnd || p.batesEnd);
      const ourBates = bs ? (be && be !== bs ? `${bs} – ${be}` : bs) : "";
      if (ourBates) row.bates.push(ourBates);
      const stamped = theirs().batesOf(ex);
      if (stamped && stamped !== ourBates) row.theirBates.push(stamped);
      if (ex.deposition && ex.deposition.witness) row.aliases.push({ role: "depo", label: "Transcript", where: `${ex.deposition.witness} deposition`, auto: true, key });
      (Array.isArray(ex.aliases) ? ex.aliases : []).forEach((a, n) => {
        if (a && str(a.label).trim()) row.aliases.push({ role: roleOf(a.role), label: str(a.label).trim(), where: str(a.where).trim(), key, n });
      });
      if (!row.description) row.description = str(ex.userDescription || ex.description || exportApi().sourceOf(ex));
    });
    return [...byRoot.values()];
  }

  /** Bates numbers in a range text "DEF000010 – DEF000014" -> { prefix, from, to } */
  function rangeOf(text) {
    const found = theirs().batesIn(text);
    if (!found.length) return null;
    const a = found[0], b = found[found.length - 1];
    return a.prefix === b.prefix ? { prefix: a.prefix, from: Math.min(a.number, b.number), to: Math.max(a.number, b.number) } : { prefix: a.prefix, from: a.number, to: a.number };
  }

  /** The rows that go by the name in the query, best match first: [{ row, score, why }] */
  function lookup(caseData, query) {
    const q = str(query).trim();
    if (!q) return [];
    const side = sideOf(q);
    const want = norm(q);
    const bates = theirs().batesIn(q.toUpperCase())[0] || null;
    const out = [];
    rows(caseData).forEach(row => {
      let score = 0, why = "";
      const hit = (s, w) => { if (s > score) { score = s; why = w; } };
      if (bates) {
        [...row.bates, ...row.theirBates].forEach(r => {
          const range = rangeOf(r);
          if (range && range.prefix === bates.prefix && bates.number >= range.from && bates.number <= range.to) hit(10, `Bates ${r}`);
        });
      }
      row.trial.forEach(t => { if (norm(t) === want || t.toLowerCase() === q.toLowerCase()) hit(9, `trial exhibit ${t}`); });
      row.aliases.forEach(a => {
        if (!want || norm(a.label) !== want) return;
        const sideMatch = side === "theirs" ? a.role === "theirs" || /\bdef|their|respond/i.test(a.where) : side === "ours" ? a.role !== "theirs" : true;
        hit(sideMatch ? 8 : 5, `${ROLES[a.role] || "Exhibit"} ${a.label}${a.where ? ` (${a.where})` : ""}`);
      });
      if (side !== "theirs") row.ours.forEach(id => { if (want && norm(id) === want) hit(side === "ours" ? 8 : 6, `our ${id}`); });
      if (!score && want.length >= 4 && row.description.toLowerCase().includes(want)) hit(2, "description");
      if (score) out.push({ row, score, why });
    });
    return out.sort((a, b) => b.score - a.score);
  }

  function addAlias(caseData, ref, { role, label, where } = {}) {
    const ex = findExhibit(caseData, ref);
    if (!ex) return { error: `No exhibit "${ref}".` };
    const clean = { role: roleOf(role), label: str(label).trim(), where: str(where).trim() };
    if (!clean.label) return { error: "Say what it's called there, for example \"Exhibit B\"." };
    if (!Array.isArray(ex.aliases)) ex.aliases = [];
    const same = ex.aliases.find(a => roleOf(a.role) === clean.role && norm(a.label) === norm(clean.label) && str(a.where).toLowerCase() === clean.where.toLowerCase());
    if (same) return { exhibit: ex.id, alias: same, already: true };
    ex.aliases.push(clean);
    return { exhibit: ex.id, alias: clean };
  }

  function removeAlias(caseData, ref, n) {
    const ex = findExhibit(caseData, ref);
    if (!ex || !Array.isArray(ex.aliases) || !ex.aliases[n]) return false;
    ex.aliases.splice(n, 1);
    return true;
  }

  const aliasText = a => `${ROLES[a.role] || "Exhibit"}: ${a.label}${a.where ? ` (${a.where})` : ""}`;

  /** One line per row for the agent: "Exhibit 3 = P-2 = DEF000010 – DEF000014 = Their exhibit: B (Def. MSJ)" */
  function lineOf(row) {
    return [row.ours.join(" / "), ...row.trial, ...row.bates, ...row.theirBates.map(b => `their Bates ${b}`), ...row.aliases.map(aliasText)].join(" = ")
      + (row.description ? ` — ${row.description.slice(0, 80)}` : "");
  }

  function html(caseData, { title = "Exhibit concordance" } = {}) {
    const cell = "border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left;";
    const body = rows(caseData).map(row => `<tr>
      <td style="${cell} font-weight: bold;">${esc(row.ours.join(" / "))}</td>
      <td style="${cell}">${esc(row.trial.join(", "))}</td>
      <td style="${cell}">${esc([...row.bates, ...row.theirBates].join("; "))}</td>
      <td style="${cell}">${row.aliases.map(a => esc(aliasText(a))).join("<br>")}</td>
      <td style="${cell}">${esc(row.description)}</td></tr>`).join("");
    return `${title ? `<div style="text-align: center; font-weight: bold; margin: 12pt 0;">${esc(title)}</div>` : ""}
      <table data-concordance style="width: 100%; border-collapse: collapse; font-size: 10pt; line-height: 1.3;">
        <thead><tr>${["Our exhibit", "Trial", "Bates", "Also called", "Description"].map((h, i) => `<th style="${cell} width: ${[14, 8, 20, 28, 30][i]}%;">${h}</th>`).join("")}</tr></thead>
        <tbody>${body}</tbody>
      </table>`;
  }

  return { ROLES, norm, sideOf, rows, lookup, addAlias, removeAlias, findExhibit, lineOf, aliasText, html };
});
