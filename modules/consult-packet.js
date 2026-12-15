// Lawyer consult packet (issue #349): one export that makes an hour with a lawyer count. The case's caption and
// posture, the claims, the chronology, upcoming deadlines, open discovery problems, the key exhibits with the pages
// that matter, and the questions the person wrote. It states facts and questions; it never gives an opinion.
// Pure logic shared by the browser and the tests.
//
//   caseData.consult = { goal, questions: [{ id, text, drafted }], exhibits: [label] }
//   ConsultPacket.build(caseData, { today }) -> the packet's sections
//   ConsultPacket.html(packet)               -> printable HTML
//   ConsultPacket.citedPages(packet)         -> [{ label, page }] for the zip
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConsultPacket = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, path) => (isNode ? require(path) : self[name]);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  // The local day: in the evening west of UTC, toISOString() is already tomorrow
  const isoDay = d => { const t = new Date(d); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  const NOTE = "Prepared by the party for a consultation with a lawyer. It lists facts, documents and questions; it contains no legal opinion.";

  function data(caseData) {
    if (!caseData.consult || typeof caseData.consult !== "object") caseData.consult = {};
    const c = caseData.consult;
    if (!Array.isArray(c.questions)) c.questions = [];
    if (!Array.isArray(c.exhibits)) c.exhibits = [];
    c.goal = str(c.goal);
    return c;
  }
  let seq = 0;
  function addQuestion(caseData, text, { drafted = false } = {}) {
    const t = clip(text, 1000);
    if (!t) return null;
    const q = { id: `cq-${Date.now().toString(36)}-${(seq++).toString(36)}`, text: t, drafted: !!drafted };
    data(caseData).questions.push(q);
    return q;
  }
  function moveQuestion(caseData, id, by) {
    const list = data(caseData).questions, i = list.findIndex(q => q.id === id), j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    return true;
  }
  function removeQuestion(caseData, id) {
    const c = data(caseData), n = c.questions.length;
    c.questions = c.questions.filter(q => q.id !== id);
    return c.questions.length < n;
  }

  // "#[Exhibit 3, Pg 2]" and "#[Exhibit 3, Pg 2-4]" citations in a text
  const CITE = /#\[\s*(Exhibit\s+[\w.-]+)(?:\s*,\s*(?:Pg|Page|p\.?)\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*\]/gi;
  function citations(text) {
    const out = [];
    let m;
    CITE.lastIndex = 0;
    while ((m = CITE.exec(str(text)))) {
      const from = Number(m[2]) || 0, to = Number(m[3]) || from;
      out.push({ label: m[1].replace(/\s+/g, " "), pages: from ? Array.from({ length: Math.min(to - from + 1, 20) }, (_, k) => from + k) : [] });
    }
    return out;
  }

  function keyExhibits(caseData, chosen) {
    const exhibits = need("CaseDocs", "./case-documents").exhibits(caseData);
    const tally = new Map();
    (caseData.timeline || []).forEach(e => citations(`${e.event || ""} ${e.response || ""}`).forEach(c => {
      const t = tally.get(c.label.toLowerCase()) || { count: 0, pages: new Set() };
      t.count++; c.pages.forEach(p => t.pages.add(p));
      tally.set(c.label.toLowerCase(), t);
    }));
    const pick = chosen.length ? chosen : [...tally.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 10).map(([k]) => k);
    return pick.map(label => {
      const ex = exhibits.find(e => str(e.id).toLowerCase() === str(label).toLowerCase());
      if (!ex) return null;
      const t = tally.get(str(ex.id).toLowerCase());
      return { label: ex.id, description: clip(ex.userDescription || ex.description || ex.name, 200), pageCount: (ex.pages || []).length, pages: t ? [...t.pages].sort((a, b) => a - b) : [], citedIn: t ? t.count : 0 };
    }).filter(Boolean);
  }

  function build(caseData, { today = new Date() } = {}) {
    const c = data(caseData);
    const info = caseData.caseInfo || {};
    const day = isoDay(today);
    const side = String(caseData.partyRole || "").toUpperCase() === "DEFENDANT" ? "Defendant" : "Plaintiff";
    const docs = need("CaseDocs", "./case-documents");
    const counts = (caseData.counts || []).map((k, i) => ({ number: i + 1, title: clip(k.title, 200), description: clip(k.description, 600), answer: clip(k.answer, 300) }));
    const timeline = (caseData.timeline || []).map((e, i) => ({ number: i + 1, date: str(e.date), event: clip(e.event || e.description, 500), status: str(e.status), response: clip(e.response, 300) }))
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
    let deadlines = [];
    try { deadlines = need("CalendarExport", "./calendar-export").events(caseData, { now: today }).filter(e => e.date >= day).slice(0, 25).map(e => ({ date: e.date, time: e.time || "", title: clip(e.title, 240) })); } catch {}
    let discovery = [];
    try {
      const D = need("Deficiencies", "./deficiencies");
      discovery = D.rows(caseData, { today: day, readOnly: true }).filter(r => D.DEFICIENT.has(r.status))
        .map(r => ({ label: `${D.kindName(r.kind)} ${r.number}`, text: clip(r.text, 240), response: clip(r.response, 240) || "(no response)", status: D.STATUSES[r.status] || r.status, due: r.due }));
    } catch {}
    const posture = [
      docs.complaint && docs.complaint(caseData) ? "A complaint is in the case file." : "",
      docs.answer && docs.answer(caseData) ? "An answer is in the case file." : "",
      counts.length ? `${counts.length} count${counts.length === 1 ? "" : "s"} listed.` : "",
      (caseData.interrogatories || []).length || (caseData.documentRequests || []).length ? `Discovery: ${(caseData.interrogatories || []).length} interrogatories and ${(caseData.documentRequests || []).length} requests for production in the file.` : "",
      `${docs.exhibits(caseData).length} exhibits in the file.`
    ].filter(Boolean);
    return {
      title: `${str(info.plaintiff) || "Plaintiff"} v. ${str(info.defendant) || "Defendant"}`,
      prepared: day,
      caption: { court: [str(info.courtType), str(info.county) ? (/\bcounty$/i.test(str(info.county).trim()) ? str(info.county).trim() : `${str(info.county).trim()} County`) : "", str(info.courtDistrict)].filter(Boolean).join(", "), caseNumber: str(info.caseNumber), judge: str(info.judge), plaintiff: str(info.plaintiff), defendant: str(info.defendant), side },
      goal: clip(c.goal, 1500), posture, counts, timeline, deadlines, discovery,
      exhibits: keyExhibits(caseData, c.exhibits),
      questions: c.questions.map(q => q.text)
    };
  }

  const citedPages = packet => packet.exhibits.flatMap(x => (x.pages.length ? x.pages : [1]).map(page => ({ label: x.label, page })));

  function html(p) {
    const section = (title, body) => body ? `<h2>${esc(title)}</h2>${body}` : "";
    const table = (head, rows) => rows.length ? `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : "";
    return `<div class="consult-packet" style="font-family: Georgia, 'Times New Roman', serif; font-size: 11pt; line-height: 1.45; color: #000;">
      <h1 style="font-size: 18pt; margin-bottom: 2px;">Consultation packet: ${esc(p.title)}</h1>
      <p style="margin-top: 0;">Prepared ${esc(p.prepared)} by the ${esc(p.caption.side.toLowerCase())}. <em>${esc(NOTE)}</em></p>
      ${section("Questions for the lawyer", p.questions.length ? `<ol>${p.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ol>` : "<p>(No questions written yet.)</p>")}
      ${section("What I'm hoping to get out of this", p.goal ? `<p>${esc(p.goal)}</p>` : "")}
      ${section("The case", `<p>${[p.caption.court, p.caption.caseNumber ? `Case No. ${p.caption.caseNumber}` : "", p.caption.judge ? `Judge ${p.caption.judge}` : ""].filter(Boolean).map(esc).join(" · ") || "(Court details not filled in.)"}</p><p>${esc(p.caption.plaintiff || "Plaintiff")}, plaintiff, v. ${esc(p.caption.defendant || "Defendant")}, defendant. I am the ${esc(p.caption.side.toLowerCase())}.</p>${p.posture.length ? `<ul>${p.posture.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`)}
      ${section("Claims", p.counts.length ? `<ol>${p.counts.map(k => `<li><strong>${esc(k.title)}</strong>${k.description ? `: ${esc(k.description)}` : ""}${k.answer ? `<br><em>Answer:</em> ${esc(k.answer)}` : ""}</li>`).join("")}</ol>` : "")}
      ${section("Upcoming deadlines", table(["Date", "What"], p.deadlines.map(d => [`${d.date}${d.time ? ` ${d.time}` : ""}`, d.title])))}
      ${section("Open discovery problems", table(["Request", "What it asks", "Their response", "Status"], p.discovery.map(d => [d.label, d.text, d.response, d.status + (d.due ? ` (due ${d.due})` : "")])))}
      ${section("Key exhibits", table(["Exhibit", "What it is", "Pages that matter"], p.exhibits.map(x => [x.label, x.description, x.pages.length ? x.pages.join(", ") : `all ${x.pageCount}`])))}
      ${section("Chronology", table(["#", "Date", "Fact", "Status"], p.timeline.map(e => [String(e.number), e.date, e.event, e.status])))}
    </div>`;
  }

  return { NOTE, data, addQuestion, moveQuestion, removeQuestion, citations, keyExhibits, build, html, citedPages };
});
