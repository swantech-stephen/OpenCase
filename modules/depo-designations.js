// Deposition designations (issue #565): the page:line ranges of a deposition a party will read at trial, the other
// side's counter-designations, objections with a ruling slot, a designation list to file and a reading script in
// transcript order. Ranges are checked against the transcript parsed by depositions.js; overlapping or touching
// ranges from the same side are merged. Pure logic shared by the browser and the tests.
//
//   DepoDesignations.list(caseData, { exhibit })         ->  [{ id, exhibit, from, to, by, purpose, objection, ruling }]
//   DepoDesignations.add(caseData, { exhibit, from, to, by, purpose, objection })  ->  { entry } or { error }
//   DepoDesignations.set(caseData, id, fields) / remove(caseData, id)
//   DepoDesignations.merged(caseData, exhibit, by)       ->  merged ranges for one side, each with its text and cite
//   DepoDesignations.script(caseData, exhibit)           ->  what is read, in order, leaving out sustained objections
//   DepoDesignations.listHtml(caseData, opts) / scriptHtml(caseData, exhibit, opts)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DepoDesignations = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const depos = () => (isNode ? require("./depositions") : self.Depositions);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const SIDES = { ours: "Our designation", theirs: "Their counter-designation" };
  const RULINGS = ["", "overruled", "sustained", "withdrawn"];
  const parseRef = s => { const m = str(s).match(/^(\d+)\s*:\s*(\d+)$/); return m ? { page: Number(m[1]), line: Number(m[2]) } : null; };
  const key = r => r.page * 1000 + r.line;
  const refText = r => `${r.page}:${r.line}`;

  function list(caseData, { exhibit = "" } = {}) {
    const raw = Array.isArray(caseData && caseData.depoDesignations) ? caseData.depoDesignations : [];
    const ex = str(exhibit).toLowerCase();
    return raw
      .filter(d => d && parseRef(d.from) && parseRef(d.to) && (!ex || str(d.exhibit).toLowerCase() === ex))
      .map(d => ({ id: str(d.id), exhibit: str(d.exhibit), from: str(d.from), to: str(d.to), by: d.by === "theirs" ? "theirs" : "ours",
        purpose: str(d.purpose), objection: str(d.objection), ruling: RULINGS.includes(d.ruling) ? d.ruling : "" }))
      .sort((a, b) => a.exhibit.localeCompare(b.exhibit) || key(parseRef(a.from)) - key(parseRef(b.from)) || key(parseRef(a.to)) - key(parseRef(b.to)));
  }

  /** Adds a range after checking it against the transcript. by: "ours" or "theirs" (a counter-designation). */
  function add(caseData, { exhibit, from, to, by = "ours", purpose = "", objection = "" } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const q = depos().quote(caseData, exhibit, from, to || undefined);
    if (q.error) return { error: q.error };
    const a = parseRef(from), b = parseRef(to || from);
    const [lo, hi] = key(a) <= key(b) ? [a, b] : [b, a];
    if (!Array.isArray(caseData.depoDesignations)) caseData.depoDesignations = [];
    const entry = { id: `dd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, exhibit: q.exhibit, from: refText(lo), to: refText(hi),
      by: by === "theirs" ? "theirs" : "ours", purpose: str(purpose).slice(0, 300), objection: str(objection).slice(0, 300), ruling: "" };
    caseData.depoDesignations.push(entry);
    return { entry, text: q.text, cite: q.cite };
  }

  function set(caseData, id, fields = {}) {
    const d = (caseData && caseData.depoDesignations || []).find(x => x && x.id === id);
    if (!d) return null;
    if ("purpose" in fields) d.purpose = str(fields.purpose).slice(0, 300);
    if ("objection" in fields) d.objection = str(fields.objection).slice(0, 300);
    if ("ruling" in fields && RULINGS.includes(fields.ruling)) d.ruling = fields.ruling;
    return d;
  }

  function remove(caseData, id) {
    const raw = caseData && caseData.depoDesignations;
    const i = Array.isArray(raw) ? raw.findIndex(x => x && x.id === id) : -1;
    if (i < 0) return false;
    raw.splice(i, 1);
    return true;
  }

  /**
   * One side's ranges in a transcript, merged where they overlap or touch (the next line in the transcript), with
   * the words read and the citation. Ranges whose objection was sustained are left out when skipSustained is set.
   */
  function merged(caseData, exhibit, by = "ours", { skipSustained = false } = {}) {
    const ex = depos().find(caseData, exhibit);
    if (!ex) return [];
    const ls = depos().lines(ex);
    const pos = new Map(ls.map((l, i) => [key(l), i]));
    const index = (ref, up) => {                         // nearest transcript line at or after (or before) a ref
      const k = key(parseRef(ref));
      if (pos.has(k)) return pos.get(k);
      const i = up ? ls.findIndex(l => key(l) >= k) : ls.map(key).filter(x => x <= k).length - 1;
      return i;
    };
    const spans = list(caseData, { exhibit: ex.id })
      .filter(d => d.by === by && !(skipSustained && d.ruling === "sustained"))
      .map(d => ({ a: index(d.from, true), b: index(d.to, false), ids: [d.id], purposes: d.purpose ? [d.purpose] : [] }))
      .filter(s => s.a >= 0 && s.b >= s.a)
      .sort((x, y) => x.a - y.a || x.b - y.b);
    const out = [];
    for (const s of spans) {
      const last = out[out.length - 1];
      if (last && s.a <= last.b + 1) {
        last.b = Math.max(last.b, s.b); last.ids.push(...s.ids);
        s.purposes.forEach(p => { if (!last.purposes.includes(p)) last.purposes.push(p); });
      } else out.push({ ...s, ids: [...s.ids], purposes: [...s.purposes] });
    }
    return out.map(s => {
      const picked = ls.slice(s.a, s.b + 1);
      return { exhibit: ex.id, witness: ex.deposition.witness, by, from: refText(picked[0]), to: refText(picked[picked.length - 1]),
        cite: depos().cite(ex.deposition.witness, picked[0], picked[picked.length - 1]), lines: picked.map(l => ({ ref: refText(l), text: l.text })),
        text: picked.map(l => l.text).join(" ").replace(/\s+/g, " ").trim(), ids: s.ids, purpose: s.purposes.join("; "), start: s.a };
    });
  }

  /** What is read at trial from one transcript, in transcript order: both sides' ranges, without sustained ones */
  function script(caseData, exhibit) {
    return ["ours", "theirs"].flatMap(by => merged(caseData, exhibit, by, { skipSustained: true }))
      .sort((a, b) => a.start - b.start || (a.by === "ours" ? -1 : 1));
  }

  /** Transcripts that have at least one designation */
  const exhibits = caseData => [...new Set(list(caseData).map(d => d.exhibit))].filter(id => depos().find(caseData, id));

  function listHtml(caseData, { caseTitle = "", party = "", side = "ours" } = {}) {
    const ids = exhibits(caseData);
    const who = party ? esc(party) : side === "ours" ? "We" : "They";
    const parts = [`<h2 style="text-align:center">${side === "ours" ? "DEPOSITION DESIGNATIONS" : "COUNTER-DESIGNATIONS"}</h2>`];
    if (caseTitle) parts.push(`<p style="text-align:center">${esc(caseTitle)}</p>`);
    parts.push(`<p>${who} ${party ? "designates" : "designate"} the following portions of deposition testimony to be read at trial${side === "ours" ? "" : " in response to the other side's designations"}, cited by page and line of the transcript.</p>`);
    if (!ids.length) parts.push("<p>None.</p>");
    for (const id of ids) {
      const ex = depos().find(caseData, id);
      const rows = merged(caseData, id, side);
      if (!rows.length) continue;
      parts.push(`<h3>Deposition of ${esc(ex.deposition.witness)}${ex.deposition.date ? `, taken ${esc(ex.deposition.date)}` : ""} (${esc(id)})</h3>`);
      parts.push(`<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><thead><tr><th>Page:line</th><th>Testimony</th><th>Purpose</th><th>Objection</th><th>Ruling</th></tr></thead><tbody>${rows.map(r => {
        const own = list(caseData, { exhibit: id }).filter(d => r.ids.includes(d.id));
        const objections = own.map(d => d.objection).filter(Boolean).join("; ");
        const rulings = [...new Set(own.map(d => d.ruling).filter(Boolean))].join("; ");
        return `<tr><td>${esc(r.from)}${r.to !== r.from ? `–${esc(r.to)}` : ""}</td><td>${esc(r.text.length > 240 ? `${r.text.slice(0, 239)}…` : r.text)}</td><td>${esc(r.purpose)}</td><td>${esc(objections)}</td><td>${esc(rulings)}</td></tr>`;
      }).join("")}</tbody></table>`);
    }
    return parts.join("\n");
  }

  function scriptHtml(caseData, exhibit, { ours = "Plaintiff", theirs = "Defendant" } = {}) {
    const ex = depos().find(caseData, exhibit);
    if (!ex) return "";
    const parts = script(caseData, exhibit);
    const head = `<h2>Reading script: deposition of ${esc(ex.deposition.witness)}</h2><p>Read in this order. Each part says who designated it and its page and line, so the court and the other side can follow.</p>`;
    if (!parts.length) return `${head}<p>No designations to read.</p>`;
    return head + parts.map((p, i) => `<section style="margin:0 0 14px"><p><strong>${i + 1}. ${esc(p.cite)}</strong> (${esc(p.by === "ours" ? ours : theirs)}${p.purpose ? `: ${esc(p.purpose)}` : ""})</p>${p.lines.map(l => `<p style="margin:0 0 2px"><span style="color:#667">${esc(l.ref)}</span>&nbsp;&nbsp;${esc(l.text)}</p>`).join("")}</section>`).join("");
  }

  return { SIDES, RULINGS, parseRef, list, add, set, remove, merged, script, exhibits, listHtml, scriptHtml };
});
