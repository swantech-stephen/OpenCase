// Shared module: Appeals (issue #317)
// After judgment: the time to file a notice of appeal (counted from the judgment's entry under the court's rules),
// the record on appeal (chosen documents and pages, numbered R. 1, R. 2 ... with an index) and the appellate brief
// (its sections, word count against the court's limit, and record citations checked against the record).
// Record citations such as "R. 12" resolve to the document page they stand for, like exhibit citations do.
//
// Data: caseData.appeal = { side: "appellant" | "appellee", judgmentOn, noticeFiledOn, court,
//   record: [{ uid, pages: [1-based page numbers] | null (every page) }], brief: { <section id>: text } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Appeals = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const caseDocs = () => (node ? require("./case-documents") : self.CaseDocs);
  const jurisdictions = () => (node ? require("./jurisdictions") : self.Jurisdictions);
  const clerkDates = () => (node ? require("./clerk-dates") : self.ClerkDates);
  const exhibitRef = () => (node ? require("./exhibit-ref") : self.ExhibitRef);

  const isObj = v => v && typeof v === "object" && !Array.isArray(v);
  const iso = v => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

  /** The brief's sections, in the order most appellate rules list them */
  const SECTIONS = [
    { id: "statement", label: "Statement of the case" },
    { id: "issues", label: "Issues presented" },
    { id: "facts", label: "Statement of facts", needsCites: true },
    { id: "standard", label: "Standard of review" },
    { id: "argument", label: "Argument" },
    { id: "conclusion", label: "Conclusion" }
  ];

  function state(caseData) {
    if (!isObj(caseData.appeal)) caseData.appeal = {};
    const a = caseData.appeal;
    if (!Array.isArray(a.record)) a.record = [];
    if (!isObj(a.brief)) a.brief = {};
    if (a.side !== "appellee") a.side = "appellant";
    return a;
  }
  const peek = caseData => (isObj(caseData && caseData.appeal) ? caseData.appeal : null);

  /** A document's lasting id (the same one the incident journal and other features use) */
  function uidOf(doc) {
    if (!doc.uid) doc.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return doc.uid;
  }

  /** Every uploaded document: { doc, kind, index, label } with label as citations name it ("Exhibit 3", "Answer") */
  function documents(caseData) {
    const store = caseDocs();
    const out = [];
    store.exhibits(caseData).forEach((doc, index) => out.push({ doc, kind: "exhibit", index, label: doc.id || `Exhibit ${index + 1}` }));
    const answer = store.answer(caseData);
    if (answer) out.push({ doc: answer, kind: "answer", index: 0, label: "Answer" });
    const complaint = store.complaint ? store.complaint(caseData) : null;
    if (complaint) out.push({ doc: complaint, kind: "complaint", index: 0, label: "Complaint" });
    store.discovery(caseData).forEach((doc, index) => out.push({ doc, kind: "discovery", index, label: exhibitRef().discoveryLabel(doc, index) }));
    return out;
  }
  const titleOf = doc => String(doc.name || doc.description || doc.fileName || "").trim();
  const pageCount = doc => (Array.isArray(doc.pages) ? doc.pages.length : 0);

  /**
   * The record as it will be numbered: [{ tab, uid, kind, index, label, title, pages: [{ docPage (0-based), r }],
   * from, to }]. Entries whose document is gone, or whose pages are all out of range, are left out and listed in
   * `missing`.
   */
  function layout(caseData) {
    const a = peek(caseData);
    const entries = [];
    const missing = [];
    if (!a || !Array.isArray(a.record)) return { entries, missing, total: 0 };
    const docs = documents(caseData);
    let r = 0;
    a.record.forEach(item => {
      const found = docs.find(d => d.doc.uid && d.doc.uid === item.uid);
      if (!found) { missing.push(item); return; }
      const count = pageCount(found.doc);
      const wanted = Array.isArray(item.pages) && item.pages.length ? item.pages : Array.from({ length: count }, (_, i) => i + 1);
      const pages = wanted.filter(n => Number.isInteger(n) && n >= 1 && n <= count).map(n => ({ docPage: n - 1, r: ++r }));
      if (!pages.length) { missing.push(item); return; }
      entries.push({ tab: entries.length + 1, uid: item.uid, kind: found.kind, index: found.index, label: found.label,
        title: titleOf(found.doc), pages, from: pages[0].r, to: pages[pages.length - 1].r });
    });
    return { entries, missing, total: r };
  }

  /** "1-3, 5" -> [1, 2, 3, 5]; blank or "all" -> null (every page). Bad parts are skipped. */
  function parsePages(text) {
    const s = String(text ?? "").trim();
    if (!s || /^all$/i.test(s)) return null;
    const out = [];
    s.replace(/\s*[-–—]\s*/g, "-").split(/[,;\s]+/).forEach(part => {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!m) return;
      const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
      for (let n = Math.min(a, b); n <= Math.max(a, b) && out.length < 5000; n++) if (n >= 1 && !out.includes(n)) out.push(n);
    });
    return out.length ? out : null;
  }
  /** [1, 2, 3, 5] -> "1-3, 5" */
  function pagesText(pages) {
    if (!Array.isArray(pages) || !pages.length) return "all";
    const sorted = [...pages].sort((a, b) => a - b);
    const runs = [];
    sorted.forEach(n => { const last = runs[runs.length - 1]; if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]); });
    return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
  }

  /** Adds a document to the record (or changes its pages if it's there). Returns the record item. */
  function addToRecord(caseData, doc, pages = null) {
    const a = state(caseData);
    const uid = uidOf(doc);
    let item = a.record.find(r => r.uid === uid);
    if (!item) { item = { uid, pages: null }; a.record.push(item); }
    item.pages = Array.isArray(pages) && pages.length ? pages : null;
    return item;
  }
  function removeFromRecord(caseData, uid) {
    const a = state(caseData);
    const i = a.record.findIndex(r => r.uid === uid);
    if (i >= 0) a.record.splice(i, 1);
    return i >= 0;
  }
  function moveInRecord(caseData, uid, by) {
    const a = state(caseData);
    const i = a.record.findIndex(r => r.uid === uid);
    const j = i + by;
    if (i < 0 || j < 0 || j >= a.record.length) return false;
    [a.record[i], a.record[j]] = [a.record[j], a.record[i]];
    return true;
  }

  // "R. 12", "R.12", "R 12", "Record 12", "ROA 12"; a range "R. 12-14" cites its first page
  const CITE = /\b(?:R|Record|ROA)\.?\s*(\d{1,5})(?:\s*[-–]\s*(\d{1,5}))?\b/g;
  const CITE_ONE = /^\s*(?:R|Record|ROA)\.?\s*(\d{1,5})(?:\s*[-–]\s*\d{1,5})?\s*$/i;

  /** What "R. 12" points at: { kind, index, page (0-based), r } or null when the record has no such page */
  function resolveCite(caseData, text) {
    const m = CITE_ONE.exec(String(text ?? ""));
    if (!m || !peek(caseData)) return null;
    const n = Number(m[1]);
    for (const e of layout(caseData).entries) {
      const p = e.pages.find(x => x.r === n);
      if (p) return { kind: e.kind, index: e.index, page: p.docPage, r: n };
    }
    return null;
  }

  /** The record citation for a document page ("R. 12"), or "" when that page isn't in the record */
  function citeFor(caseData, kind, index, page) {
    for (const e of layout(caseData).entries) {
      if (e.kind !== kind || e.index !== index) continue;
      const p = e.pages.find(x => x.docPage === page);
      if (p) return `R. ${p.r}`;
    }
    return "";
  }

  /** Every record citation in a text: [{ text, from, to }] */
  function citesIn(text) {
    const out = [];
    const s = String(text ?? "");
    let m;
    CITE.lastIndex = 0;
    while ((m = CITE.exec(s))) out.push({ text: m[0], from: Number(m[1]), to: Number(m[2] || m[1]) });
    return out;
  }

  const words = text => (String(text ?? "").match(/[A-Za-z0-9][A-Za-z0-9'’.§-]*/g) || []).length;

  /** The court's limit for a principal brief: { words, cite, unchecked } or null when none is on record */
  function briefLimit(caseData) {
    const J = jurisdictions();
    const j = J.forCase(caseData);
    const b = j && j.rules && j.rules.brief;
    return b && b.words ? { words: b.words, cite: b.cite || "", unchecked: !J.isChecked(j, "brief") } : null;
  }

  /**
   * The brief's checks: { words, limit, over, badCites: [{ section, text }], uncited: [{ section, paragraph }] }.
   * A citation past the end of the record is bad; a paragraph of the statement of facts with no record citation
   * is listed as uncited.
   */
  function checkBrief(caseData) {
    const a = peek(caseData) || {};
    const brief = isObj(a.brief) ? a.brief : {};
    const total = layout(caseData).total;
    let count = 0;
    const badCites = [];
    const uncited = [];
    SECTIONS.forEach(sec => {
      const text = String(brief[sec.id] || "");
      count += words(text);
      citesIn(text).forEach(c => { if (c.from < 1 || c.to > total || c.to < c.from) badCites.push({ section: sec.label, text: c.text }); });
      if (sec.needsCites) {
        text.split(/\n\s*\n/).map(p => p.trim()).filter(p => words(p) >= 8).forEach(p => {
          if (!citesIn(p).length) uncited.push({ section: sec.label, paragraph: p.length > 90 ? p.slice(0, 87) + "…" : p });
        });
      }
    });
    const limit = briefLimit(caseData);
    return { words: count, limit, over: !!(limit && count > limit.words), badCites, uncited, recordPages: total };
  }

  /**
   * The notice of appeal deadline: { due, days, cite, note, unchecked, steps, filed } or null without a judgment
   * date or a period on record (then { missing: true }).
   */
  function noticeDeadline(caseData) {
    const a = peek(caseData);
    const judgmentOn = a && iso(a.judgmentOn);
    if (!judgmentOn) return null;
    const J = jurisdictions();
    const j = J.forCase(caseData);
    const rule = j && j.rules && j.rules.appeal;
    if (!rule || !Number.isInteger(rule.days)) return { missing: true, judgmentOn, filed: iso(a.noticeFiledOn) };
    const D = clerkDates();
    const counted = D.addDays(judgmentOn, rule.days);
    const roll = D.rollToCourtDay(counted);
    const unchecked = !J.isChecked(j, "appeal");
    const steps = [
      `Judgment entered ${D.formatDate(judgmentOn)}.`,
      `${rule.days} days to file a notice of appeal (${rule.cite}).`
    ];
    if (rule.note) steps.push(`Note: ${rule.note}.`);
    if (roll.rolled) steps.push(`${D.formatDate(counted)} is ${roll.reason}, so it moves to the next court day.`);
    if (unchecked) steps.push("This period was entered from memory and hasn't been checked against the rule text yet; check the rule before relying on this date.");
    steps.push("Some motions after judgment (for a new trial, for example) can change this period; check the rules.");
    steps.push(`Due ${D.formatDate(roll.date)}.`);
    return { due: roll.date, days: rule.days, cite: rule.cite, note: rule.note || "", unchecked, steps, judgmentOn, filed: iso(a.noticeFiledOn) };
  }

  /** The deadline as a Deadlines entry (deadline-rules.js), or none */
  function deadlineEntries(caseData) {
    const d = noticeDeadline(caseData);
    if (!d || d.missing) return [];
    return [{ id: "appeal-notice", type: "appeal", kind: "appeal", title: "Notice of appeal", due: d.due, rule: d.cite,
      steps: d.steps, servedOn: d.judgmentOn, method: "", count: 1, done: !!d.filed }];
  }

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** The record's index as HTML: tab, document, record pages */
  function indexHtml(caseData) {
    const { entries, total } = layout(caseData);
    const info = caseData.caseInfo || {};
    const rows = entries.map(e => `<tr><td>${e.tab}</td><td>${esc(e.label)}${e.title ? ` — ${esc(e.title)}` : ""}</td><td>R. ${e.from}${e.to !== e.from ? `–${e.to}` : ""}</td></tr>`).join("");
    return `<section class="record-index"><h1>Record on appeal — index</h1>
      <p>${esc(info.plaintiff || "Plaintiff")} v. ${esc(info.defendant || "Defendant")}${info.caseNumber ? `, No. ${esc(info.caseNumber)}` : ""}</p>
      <table><thead><tr><th>Tab</th><th>Document</th><th>Pages</th></tr></thead><tbody>${rows}</tbody></table>
      <p>${total} page${total === 1 ? "" : "s"}.</p></section>`;
  }

  /** The whole record: the index, then every page with its R. number at the foot. `srcOf(page)` gives an image URL. */
  function recordHtml(caseData, { srcOf = pg => pg.imageBase64 || "" } = {}) {
    const docs = documents(caseData);
    const body = layout(caseData).entries.map(e => {
      const d = docs.find(x => x.kind === e.kind && x.index === e.index);
      return e.pages.map(p => {
        const pg = (d.doc.pages || [])[p.docPage] || {};
        const src = srcOf(pg);
        const text = pg.textExtract || pg.rawText || "";
        return `<section class="record-page"><div class="record-tab">Tab ${e.tab}: ${esc(e.label)}, page ${p.docPage + 1}</div>
          ${src ? `<img src="${esc(src)}" alt="${esc(e.label)} page ${p.docPage + 1}">` : `<pre>${esc(text)}</pre>`}
          <div class="record-num">R. ${p.r}</div></section>`;
      }).join("");
    }).join("");
    return indexHtml(caseData) + body;
  }

  /** The brief as printable HTML: cover, sections and a certificate of compliance with the word count */
  function briefHtml(caseData) {
    const a = peek(caseData) || {};
    const info = caseData.caseInfo || {};
    const brief = isObj(a.brief) ? a.brief : {};
    const check = checkBrief(caseData);
    const party = a.side === "appellee" ? "Appellee" : "Appellant";
    const paras = t => String(t || "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join("");
    const limit = check.limit;
    return `<section class="brief-cover"><p>${esc(a.court || "[Appellate court]")}</p>
      <p>${esc(info.plaintiff || "Plaintiff")} v. ${esc(info.defendant || "Defendant")}</p>
      ${info.caseNumber ? `<p>Trial court No. ${esc(info.caseNumber)}</p>` : ""}
      <h1>Brief of ${party}</h1></section>
      ${SECTIONS.map(s => brief[s.id] ? `<section><h2>${esc(s.label)}</h2>${paras(brief[s.id])}</section>` : "").join("")}
      <section><h2>Certificate of compliance</h2><p>This brief contains ${check.words.toLocaleString("en-US")} words${limit ? `, within the ${limit.words.toLocaleString("en-US")}-word limit of ${esc(limit.cite)}` : ""}, counting the sections above.</p></section>`;
  }

  return { SECTIONS, state, uidOf, documents, layout, parsePages, pagesText, addToRecord, removeFromRecord, moveInRecord,
    resolveCite, citeFor, citesIn, words, briefLimit, checkBrief, noticeDeadline, deadlineEntries, indexHtml, recordHtml, briefHtml };
});
