// Trial notebook (issue #490): the whole trial in one printable binder, assembled from what the case already holds.
// Each section is a tab: case at a glance, claims and proof, witnesses with their outlines, exhibits with their status
// and foundation gaps, an objections cheat sheet, damages, jury instructions (elements), key dates and notes pages.
// Gaps (an element with no proof, an exhibit missing foundation, a witness with no outline) are listed up front.
// Pure logic shared by the browser and the tests.
//
//   TrialNotebook.SECTIONS                        ->  [{ id, title }] in binder order
//   TrialNotebook.gaps(caseData)                  ->  [{ section, text }] what still needs work before trial
//   TrialNotebook.build(caseData, { only, today, fmt })  ->  { title, sections: [{ id, title, html }], gaps }
//   TrialNotebook.html(caseData, opts)            ->  printable HTML: contents, gaps, then one tab per page
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrialNotebook = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => (isNode ? require(file) : self[name]);
  const optional = (name, file) => { try { return need(name, file) || null; } catch { return null; } };
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = cents => `$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const SECTIONS = [
    { id: "glance", title: "Case at a glance" },
    { id: "proof", title: "Claims and proof" },
    { id: "witnesses", title: "Witnesses" },
    { id: "exhibits", title: "Exhibits" },
    { id: "objections", title: "Objections" },
    { id: "damages", title: "Damages" },
    { id: "instructions", title: "Jury instructions" },
    { id: "dates", title: "Key dates" },
    { id: "notes", title: "Notes" }
  ];

  const list = items => items.length ? `<ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>` : "";
  const none = text => `<p class="tn-none">${esc(text)}</p>`;

  /** The trial date: the next Trial event on the calendar, or the latest one */
  function trialDate(caseData, today) {
    const events = (Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : []).filter(e => e && /^\d{4}-\d{2}-\d{2}/.test(str(e.date)) && (e.type === "Trial" || /\btrial\b/i.test(str(e.title))));
    if (!events.length) return null;
    events.sort((a, b) => str(a.date).localeCompare(str(b.date)));
    return events.find(e => str(e.date).slice(0, 10) >= today) || events[events.length - 1];
  }

  // One notebook asks for the proof chart, the witness outlines and the exhibit foundations several times over (each
  // tab, then the list of gaps). They are worked out once per notebook: on a large case each takes a second or more.
  let memo = null;
  function oneNotebook(fn) {
    if (memo) return fn();
    memo = new Map();
    try { return fn(); } finally { memo = null; }
  }
  const once = (key, fn) => { if (!memo) return fn(); if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };

  function proof(caseData) {
    const B = optional("CaseBoard", "./case-board");
    return once("proof", () => { try { return B ? B.proofChart(caseData) : []; } catch { return []; } });
  }

  function witnessList(caseData) {
    const L = optional("LiveTrial", "./live-trial");
    if (!L) return [];
    return once("witnesses", () => { try { return L.witnesses(caseData).map(p => ({ person: p, items: L.checklist(caseData, p.id) })); } catch { return []; } });
  }

  function exhibitList(caseData) { return once("exhibits", () => exhibitListNow(caseData)); }
  function exhibitListNow(caseData) {
    const L = optional("LiveTrial", "./live-trial");
    const F = optional("ExhibitFoundation", "./exhibit-foundation");
    let rows = [];
    try { rows = L ? L.exhibits(caseData) : []; } catch { rows = []; }
    let report = [];
    try { report = F ? F.report(caseData) : []; } catch { report = []; }
    const byId = new Map(report.map(r => [r.label, r]));
    // Nothing marked for trial yet: every exhibit, so the foundation work still shows
    if (!rows.length) {
      const D = optional("CaseDocs", "./case-documents");
      const titles = new Map(((D && D.exhibits(caseData)) || []).map(ex => [str(ex.id), str(ex.title || ex.description || ex.name)]));
      return report.map(f => ({ label: f.label, title: titles.get(f.label) || "", status: "", typeLabel: f.typeLabel, witness: f.witness, gaps: f.gaps || [], unmarked: true }));
    }
    return rows.map(r => {
      const f = byId.get(str(r.ex && r.ex.id)) || null;
      return { label: r.label, title: str(r.ex && (r.ex.title || r.ex.description || r.ex.name)), status: r.status, typeLabel: f ? f.typeLabel : "", witness: f ? f.witness : "", gaps: f ? f.gaps || [] : [] };
    });
  }

  /** What still needs work before trial, by section */
  function gaps(caseData) { return oneNotebook(() => once("gaps", () => gapsNow(caseData))); }
  function gapsNow(caseData) {
    const out = [];
    proof(caseData).forEach(c => { if (!(c.elements || []).length) out.push({ section: "proof", text: `${c.label}: no elements listed, so the notebook can't show what it needs` }); });
    proof(caseData).forEach(c => (c.elements || []).forEach(e => {
      if (e.status === "none") out.push({ section: "proof", text: `${c.label}: nothing proves "${e.text}" yet` });
      else if (e.status === "disputed") out.push({ section: "proof", text: `${c.label}: "${e.text}" is disputed` });
    }));
    witnessList(caseData).forEach(w => { if (!w.items.length) out.push({ section: "witnesses", text: `${w.person.name}: no outline yet` }); });
    exhibitList(caseData).forEach(x => { if (x.gaps.length) out.push({ section: "exhibits", text: `${x.label}: ${x.gaps.map(g => typeof g === "string" ? g : g.text || g.label || "").filter(Boolean).join(" ")}` }); });
    const C = optional("ExhibitListCheck", "./exhibit-list-check");
    let listGaps = [];
    try { listGaps = C ? C.lines(caseData) : []; } catch { listGaps = []; }
    listGaps.forEach(text => out.push({ section: "exhibits", text }));
    return out;
  }

  function glanceHtml(caseData, { today, fmt }) {
    const info = caseData.caseInfo || {};
    const J = optional("Jurisdictions", "./jurisdictions");
    const j = J ? J.forInfo(info) : null;
    const trial = trialDate(caseData, today);
    const rows = [
      ["Case", `${esc(info.plaintiff || "Plaintiff")} v. ${esc(info.defendant || "Defendant")}`],
      ["Case number", esc(info.caseNumber || "")],
      ["Court", esc([info.courtType, info.county ? `${info.county}${j ? j.locationSuffix || "" : ""}` : "", j ? j.name : ""].filter(Boolean).join(", "))],
      ["Judge", esc(info.judge || "")],
      ["Trial", trial ? esc(`${fmt(str(trial.date).slice(0, 10))}${trial.time ? ` at ${trial.time}` : ""}${trial.location ? `, ${trial.location}` : ""}`) : ""],
      ["Jury", info.juryTrial === false ? "Bench trial" : ""]
    ].filter(r => r[1]);
    const counts = (caseData.counts || []).filter(Boolean).map((c, i) => `Count ${i + 1}: ${esc(c.title || str(c.description).slice(0, 80))}`);
    return `<table class="tn-table">${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table>${counts.length ? `<h3>Claims</h3>${list(counts)}` : ""}`;
  }

  function proofHtml(caseData) {
    const chart = proof(caseData);
    if (!chart.length) return none("No claims on the case board yet. Add the counts and their elements to see what each needs.");
    return chart.map(c => `<h3>${esc(c.label || "")}${c.title ? `: ${esc(c.title)}` : ""}</h3>${(c.elements || []).length ? `<ol>${c.elements.map(e => {
      const bits = [
        e.admissions.length ? `<strong>Admitted:</strong> ${e.admissions.map(esc).join("; ")}` : "",
        e.exhibits.length ? `<strong>Exhibits:</strong> ${e.exhibits.map(esc).join("; ")}` : "",
        e.facts.length ? `<strong>Facts:</strong> ${e.facts.map(esc).join("; ")}` : "",
        e.discovery.length ? `<strong>Discovery:</strong> ${e.discovery.map(esc).join("; ")}` : "",
        e.against.length ? `<strong>Against:</strong> ${e.against.map(esc).join("; ")}` : ""
      ].filter(Boolean);
      return `<li><strong>${esc(e.text)}</strong>${bits.length ? `<br>${bits.join("<br>")}` : ` <em>(no proof linked)</em>`}</li>`;
    }).join("")}</ol>` : none("No elements listed for this claim.")}`).join("");
  }

  function witnessesHtml(caseData) {
    const ws = witnessList(caseData);
    if (!ws.length) return none("No witnesses in People yet.");
    return ws.map(({ person, items }) => {
      const bySection = new Map();
      items.forEach(i => { if (!bySection.has(i.section)) bySection.set(i.section, []); bySection.get(i.section).push(i); });
      return `<div class="tn-witness"><h3>${esc(person.name)} <small>(${esc(str(person.role).toLowerCase())})</small></h3>${person.contact ? `<p>${esc(person.contact)}</p>` : ""}${items.length ? [...bySection].map(([s, is]) => `<h4>${esc(s)}</h4><ul class="tn-check">${is.map(i => `<li>☐ ${esc(i.text)}</li>`).join("")}</ul>`).join("") : none("No outline yet: link facts, exhibits and discovery to this person.")}</div>`;
    }).join("");
  }

  function exhibitsHtml(caseData) {
    const xs = exhibitList(caseData);
    if (!xs.length) return none("No exhibits yet.");
    return `${xs[0].unmarked ? `<p class="tn-note">None are marked as trial exhibits yet, so every exhibit is listed.</p>` : ""}<table class="tn-table"><tr><th>Exhibit</th><th>What it is</th><th>Through</th><th>Status</th><th>Foundation still needed</th></tr>${xs.map(x => `<tr><td>${esc(x.label)}</td><td>${esc(x.title)}${x.typeLabel ? `<br><small>${esc(x.typeLabel)}</small>` : ""}</td><td>${esc(x.witness)}</td><td>${esc(x.status || "Not offered")}</td><td>${x.gaps.length ? esc(x.gaps.map(g => typeof g === "string" ? g : g.text || g.label || "").join(" ")) : "—"}</td></tr>`).join("")}</table>`;
  }

  function objectionsHtml(caseData) {
    const L = optional("LiveTrial", "./live-trial");
    const J = optional("Jurisdictions", "./jurisdictions");
    const j = J ? J.forCase(caseData) : null;
    const rows = L ? L.OBJECTIONS : [];
    const note = j && j.kind !== "federal" ? `<p class="tn-note">Rule numbers are the Federal Rules of Evidence. ${esc(j.name)}'s evidence code usually tracks them, but numbers and details can differ: check your state's rules.</p>` : "";
    return `${note}<table class="tn-table"><tr><th>Objection</th><th>Rule</th><th>When</th></tr>${rows.map(o => `<tr><td>${esc(o.label)}</td><td>${esc(o.rule)}</td><td>${esc(o.when)}</td></tr>`).join("")}</table>`;
  }

  function damagesHtml(caseData, { today }) {
    const D = optional("Damages", "./damages");
    let t = null, lines = [];
    try { if (D) { t = D.totals(caseData, today); lines = D.kept(caseData); } } catch { t = null; }
    if (!t || !lines.length) return none("Nothing in the damages calculator yet.");
    return `<table class="tn-table"><tr><th>Category</th><th>What</th><th>Amount</th><th>Proof</th></tr>${lines.map(l => `<tr><td>${esc(l.category)}</td><td>${esc(l.description)}</td><td>${money(l.amount)}</td><td>${esc(l.cite || "")}</td></tr>`).join("")}</table><p><strong>Total:</strong> ${money(t.principal)}${t.interest ? `, plus interest of ${money(t.interest)}, for ${money(t.total)}` : ""}</p>`;
  }

  function instructionsHtml(caseData) {
    const JI = optional("JuryInstructions", "./jury-instructions");
    let cl = [];
    try { cl = JI ? JI.claims(caseData) : []; } catch { cl = []; }
    if (!cl.length) return none("No claims yet.");
    return `<p class="tn-note">What the jury will be told each claim requires, from the elements on the case board. The court gives the actual instructions.</p>${cl.map(c => `<h3>${esc(c.label)}: ${esc(c.title)}</h3>${c.elements.length ? `<ol>${c.elements.map(e => `<li>${esc(e)}</li>`).join("")}</ol>` : none("No elements listed.")}`).join("")}`;
  }

  function datesHtml(caseData, { fmt, max = 60 }) {
    const items = (Array.isArray(caseData.timeline) ? caseData.timeline : []).filter(t => t && str(t.event).trim());
    if (!items.length) return none("No chronology yet.");
    const sorted = items.slice().sort((a, b) => str(a.date).localeCompare(str(b.date)));
    const shown = sorted.slice(0, max);
    return `<table class="tn-table"><tr><th>Date</th><th>What happened</th><th>Status</th></tr>${shown.map(t => `<tr><td>${esc(/^\d{4}-\d{2}-\d{2}/.test(str(t.date)) ? fmt(str(t.date).slice(0, 10)) : t.date || "")}</td><td>${esc(t.event)}</td><td>${esc(t.status || "")}</td></tr>`).join("")}</table>${sorted.length > max ? `<p class="tn-note">And ${sorted.length - max} more in the chronology.</p>` : ""}`;
  }

  const notesHtml = () => `${"<div class=\"tn-lines\"></div>".repeat(3)}`;

  function build(caseData, opts = {}) { return oneNotebook(() => buildNow(caseData, opts)); }
  function buildNow(caseData, { only = null, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), fmt = d => d } = {}) {
    const c = caseData || {};
    const opts = { today, fmt };
    const makers = {
      glance: () => glanceHtml(c, opts), proof: () => proofHtml(c), witnesses: () => witnessesHtml(c), exhibits: () => exhibitsHtml(c),
      objections: () => objectionsHtml(c), damages: () => damagesHtml(c, opts), instructions: () => instructionsHtml(c), dates: () => datesHtml(c, opts), notes: notesHtml
    };
    const wanted = Array.isArray(only) && only.length ? new Set(only) : null;
    const sections = SECTIONS.filter(s => !wanted || wanted.has(s.id)).map(s => ({ id: s.id, title: s.title, html: makers[s.id]() }));
    const info = c.caseInfo || {};
    return { title: `Trial notebook: ${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}`, sections, gaps: gaps(c) };
  }

  /** opts.built: a notebook build() already made with the same options, so it isn't made twice */
  function html(caseData, opts = {}) {
    const nb = opts.built || build(caseData, opts);
    const toc = `<ol class="tn-toc">${nb.sections.map(s => `<li>${esc(s.title)}</li>`).join("")}</ol>`;
    const gapBlock = nb.gaps.length ? `<div class="tn-gaps"><h3>Still to do before trial (${nb.gaps.length})</h3>${list(nb.gaps.map(g => esc(g.text)))}</div>` : `<p class="tn-note">No gaps found in the proof, the witness outlines or the exhibit foundations.</p>`;
    return `<div class="tn-book"><section class="tn-tab tn-cover"><h1>${esc(nb.title)}</h1>${toc}${gapBlock}</section>${nb.sections.map((s, i) => `<section class="tn-tab" data-tab="${esc(s.id)}"><h2><span class="tn-num">${i + 1}</span> ${esc(s.title)}</h2>${s.html}</section>`).join("")}</div>`;
  }

  return { SECTIONS, gaps, build, html, trialDate };
});
