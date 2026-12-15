// Incident journal (issue #313): a day-by-day log for disputes that keep going (custody, landlord, workplace,
// harassment). Each entry records what happened, when and where, who was there, and the exhibits attached (photos,
// recordings, voice notes). It is time-stamped and fingerprinted (SHA-256 of its contents) when saved; an edit
// keeps the earlier version and its fingerprint, so a change shows as an edit, never a silent one. Pure logic shared
// with the tests: the caller computes the SHA-256 of IncidentJournal.canonical(entry).
//
// Attachments are kept by the exhibit's uid, which survives renumbering; callers pass labelOf(uid) to name them.
//   caseData.journal = [{ id, at, recordedAt, text, where, who: [], exhibits: [uid], source, sha256,
//                         history: [{ editedAt, sha256, before: { at, text, where, who, exhibits } }], eventIndex? }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IncidentJournal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const FIELDS = ["at", "text", "where", "who", "exhibits"];
  const list = caseData => (Array.isArray(caseData.journal) ? caseData.journal : (caseData.journal = []));
  const people = v => (Array.isArray(v) ? v : str(v).split(/[,;\n]/)).map(s => str(s).trim()).filter(Boolean).slice(0, 30);
  const localStamp = d => { const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return x.toISOString().slice(0, 16); };
  const cleanAt = v => { const s = str(v).trim(); if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?/.test(s)) return s.slice(0, 16).replace(" ", "T"); const d = new Date(s); return isNaN(d) ? "" : localStamp(d); };

  function clean(fields) {
    return {
      at: cleanAt(fields.at),
      text: str(fields.text).trim().slice(0, 20000),
      where: str(fields.where).trim().slice(0, 300),
      who: people(fields.who),
      exhibits: [...new Set((fields.exhibits || []).map(str).filter(Boolean))]
    };
  }

  /** What is fingerprinted: the entry's facts and when it was first recorded, in a fixed order */
  function canonical(entry) {
    return JSON.stringify({ id: str(entry.id), recordedAt: str(entry.recordedAt), source: str(entry.source), ...Object.fromEntries(FIELDS.map(k => [k, k === "who" || k === "exhibits" ? (entry[k] || []).map(str) : str(entry[k])])) });
  }

  /** A new entry (not yet fingerprinted: set entry.sha256 from canonical(entry)) */
  function add(caseData, fields, { now = new Date(), source = "computer" } = {}) {
    const c = clean(fields);
    if (!c.text) return { error: "Write what happened." };
    const n = list(caseData).reduce((m, e) => Math.max(m, Number(str(e.id).replace(/\D/g, "")) || 0), 0) + 1;
    const entry = { id: `J${n}`, ...c, at: c.at || localStamp(now), recordedAt: now.toISOString(), source: source === "phone" ? "phone" : "computer", sha256: "", history: [] };
    list(caseData).push(entry);
    return { entry };
  }

  /** An edit: the earlier version and its fingerprint are kept. Returns the entry (refingerprint it), or an error. */
  function edit(caseData, id, fields, { now = new Date() } = {}) {
    const entry = find(caseData, id);
    if (!entry) return { error: `No journal entry ${id}.` };
    const c = clean({ ...pick(entry), ...fields });
    if (!c.text) return { error: "An entry can't be empty." };
    if (!c.at) c.at = str(entry.at); // a cleared or unreadable date keeps the one it had
    if (FIELDS.every(k => JSON.stringify(c[k]) === JSON.stringify(entry[k]))) return { entry, unchanged: true };
    entry.history = entry.history || [];
    entry.history.push({ editedAt: now.toISOString(), sha256: str(entry.sha256), before: pick(entry) });
    Object.assign(entry, c);
    return { entry };
  }

  const pick = e => Object.fromEntries(FIELDS.map(k => [k, Array.isArray(e[k]) ? [...e[k]] : str(e[k])]));
  const find = (caseData, id) => list(caseData).find(e => str(e.id).toLowerCase() === str(id).trim().toLowerCase()) || null;

  /** Its state: "ok", "edited" (with the edits listed), or "changed" when it no longer matches its fingerprint */
  function check(entry, sha256Now) {
    if (entry.sha256 && sha256Now && entry.sha256 !== sha256Now) return { state: "changed", text: "Changed outside the journal: it no longer matches its fingerprint." };
    const n = (entry.history || []).length;
    return n ? { state: "edited", text: `Edited ${n} time${n === 1 ? "" : "s"}, last on ${str(entry.history[n - 1].editedAt).slice(0, 10)}. Earlier versions are kept.` } : { state: "ok", text: "Unchanged since it was recorded." };
  }

  /** Entries by date range and person (a name or part of one), oldest first */
  function filter(caseData, { from = "", to = "", person = "", text = "" } = {}) {
    const p = str(person).trim().toLowerCase(), q = str(text).trim().toLowerCase();
    return list(caseData).filter(e => {
      const day = str(e.at).slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (p && !(e.who || []).some(w => w.toLowerCase().includes(p)) && !str(e.text).toLowerCase().includes(p)) return false;
      if (q && !`${e.text} ${e.where} ${(e.who || []).join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => str(a.at).localeCompare(str(b.at)) || str(a.recordedAt).localeCompare(str(b.recordedAt)));
  }

  /** The chronology event an entry becomes: the date, what happened (where, who) and its exhibits cited */
  function toEvent(entry, labelOf = id => id) {
    const detail = [entry.where ? `at ${entry.where}` : "", (entry.who || []).length ? `present: ${entry.who.join(", ")}` : ""].filter(Boolean).join("; ");
    const cites = (entry.exhibits || []).map(labelOf).filter(Boolean).map(l => `#[${l}]`).join(" ");
    return {
      date: str(entry.at).slice(0, 10),
      event: `${str(entry.text).replace(/\s+/g, " ").trim()}${detail ? ` (${detail})` : ""} [Journal ${entry.id}, recorded ${str(entry.recordedAt).slice(0, 16).replace("T", " ")} UTC]${cites ? ` ${cites}` : ""}`,
      journal: entry.id
    };
  }

  /** The printable log: a table of the entries with their fingerprints and any edits */
  function logHtml(caseData, entries, { title = "Incident journal", from = "", to = "", person = "", labelOf = id => id } = {}) {
    const info = caseData.caseInfo || {};
    const scope = [from || to ? `${from || "start"} to ${to || "today"}` : "all dates", person ? `involving ${person}` : ""].filter(Boolean).join(", ");
    const rows = entries.map(e => `<tr><td>${esc(e.id)}</td><td>${esc(str(e.at).replace("T", " "))}</td><td>${esc(e.text).replace(/\n/g, "<br>")}${e.where ? `<br><em>Where:</em> ${esc(e.where)}` : ""}${(e.who || []).length ? `<br><em>Present:</em> ${esc(e.who.join(", "))}` : ""}${(e.exhibits || []).length ? `<br><em>Attached:</em> ${esc(e.exhibits.map(labelOf).filter(Boolean).join(", "))}` : ""}${(e.history || []).length ? `<br><em>Edited:</em> ${e.history.map(h => esc(str(h.editedAt).slice(0, 16).replace("T", " "))).join(", ")} (earlier versions kept)` : ""}</td><td>${esc(str(e.recordedAt).slice(0, 16).replace("T", " "))} UTC<br>${esc(e.source)}</td><td class="journal-hash">${esc(str(e.sha256).slice(0, 16))}…</td></tr>`).join("");
    return `<h1>${esc(title)}</h1><p>${esc([info.plaintiff, info.defendant].filter(Boolean).join(" v. "))}${info.caseNumber ? `, ${esc(info.caseNumber)}` : ""}</p><p>${entries.length} entr${entries.length === 1 ? "y" : "ies"}, ${esc(scope)}. Each entry was time-stamped and fingerprinted (SHA-256) when recorded; edits are listed and the earlier versions kept.</p>` +
      `<table class="journal-log"><thead><tr><th>#</th><th>When it happened</th><th>What happened</th><th>Recorded</th><th>Fingerprint</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  return { list, add, edit, find, canonical, check, filter, toEvent, logHtml, people, FIELDS };
});
