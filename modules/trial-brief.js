// Trial brief (#533): a pretrial or trial brief put together from what the case already holds: the claims and the
// proof of each element (case board / proof chart), stipulated facts, witnesses, the trial exhibit list, motions in
// limine and the jury instructions. It shows the gaps before it drafts, and the draft cites only the record; what the
// record can't fill is left as a [bracketed] slot. Pure logic shared by the browser and the tests; the window is in
// open-trial-brief.js.
//
//   caseData.trialBrief = { theory, issuesOfLaw, relief }   (the parts only the person can write)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrialBrief = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = t => str(t).replace(/\s*#\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").trim();
  const FIELDS = { theory: 4000, issuesOfLaw: 8000, relief: 2000 };

  const CHECK = "A trial brief tells the judge what the trial is about and what the evidence will show. Many courts set its form, length and due date in the pretrial order or their local rules: check those, and file it by the date set.";

  /** The saved parts (never creates anything: reading the case must not change it) */
  const state = caseData => {
    const t = caseData && caseData.trialBrief && typeof caseData.trialBrief === "object" ? caseData.trialBrief : {};
    return Object.fromEntries(Object.keys(FIELDS).map(k => [k, str(t[k])]));
  };

  function set(caseData, fields = {}) {
    const next = state(caseData);
    Object.keys(FIELDS).forEach(k => { if (fields[k] !== undefined) next[k] = str(fields[k]).trim().slice(0, FIELDS[k]); });
    caseData.trialBrief = next;
    return { brief: next };
  }

  /**
   * Everything the brief is built from, read from a copy so nothing in the case is created or changed:
   *   { claims: [{ label, title, elements: [{ text, status, admissions, exhibits, facts, discovery, against, advice }] }],
   *     witnesses: [line], exhibits: [{ label, description }], stipulations: [{ id, text, signed }],
   *     limine: [{ id, what, ruling }], instructions: [{ label, title, elements }], damages: { total, byCategory } | null }
   */
  function gather(caseData) {
    const copy = JSON.parse(JSON.stringify(caseData || {}));
    const board = mod("case-board", "CaseBoard"), people = mod("people", "People"), tx = mod("trial-exhibits", "TrialExhibits");
    const ji = mod("jury-instructions", "JuryInstructions"), st = mod("stipulations", "Stipulations"), ml = mod("limine", "Limine");
    const dm = mod("damages", "Damages");
    const claims = board ? board.proofChart(copy).map(c => ({
      label: c.label, title: clean(c.title),
      elements: c.elements.map(e => ({ text: clean(e.text), status: e.status, admissions: e.admissions, exhibits: e.exhibits, facts: e.facts, discovery: e.discovery, against: e.against, advice: board.gapAdvice(e) }))
    })) : [];
    const exhibits = tx ? tx.list(copy).map(t => ({ label: t.label, description: clean(t.ex.userDescription || t.ex.description || t.ex.name || t.ex.id) })) : [];
    const stipulations = st ? st.list(copy).map(s => ({ id: s.id, text: clean(s.text), signed: !!s.signed })) : [];
    const results = ml ? ml.RESULTS : {};
    const limine = ml ? ml.list(copy).map(m => ({ id: m.id, what: clean(m.what), ruling: results[(m.ruling && m.ruling.result) || ""] || "Not ruled" })) : [];
    let damages = null;
    if (dm && copy.damages && Array.isArray(copy.damages.lines) && copy.damages.lines.length) {
      const t = dm.totals(copy);
      if (t.principal > 0) damages = { total: dm.money(t.total), byCategory: t.byCategory.map(c => ({ category: c.category, amount: dm.money(c.amount) })) };
    }
    return {
      claims,
      witnesses: people ? people.personsWithKnowledge(copy) : [],
      exhibits, stipulations, limine,
      instructions: ji ? ji.claims(copy).map(c => ({ label: c.label, title: c.title, elements: c.elements })) : [],
      damages
    };
  }

  /** What to fix before filing: [{ level: "gap"|"warning", text }] */
  function gaps(caseData, data = gather(caseData)) {
    const out = [];
    const s = state(caseData);
    if (!data.claims.length) out.push({ level: "gap", text: "No claims yet: add the counts of the complaint first." });
    data.claims.forEach(c => {
      if (!c.elements.length) out.push({ level: "gap", text: `${c.label} (${c.title}) has no elements on the case board, so the brief can't show what proves it.` });
      c.elements.forEach(e => { if (e.status === "none" || e.status === "disputed") out.push({ level: e.status === "none" ? "gap" : "warning", text: `${c.label}, "${e.text}": ${e.advice}` }); });
    });
    if (!data.witnesses.length) out.push({ level: "gap", text: "No witnesses: mark the people who will testify (Party, Witness or Expert) in People." });
    if (!data.exhibits.length) out.push({ level: "gap", text: "No trial exhibits: build the trial exhibit list first." });
    const unsigned = data.stipulations.filter(x => !x.signed).length;
    if (unsigned) out.push({ level: "warning", text: `${unsigned} stipulation${unsigned === 1 ? " isn't" : "s aren't"} signed yet: call them proposed until both sides sign.` });
    const open = data.limine.filter(m => m.ruling === "Not ruled").length;
    if (open) out.push({ level: "warning", text: `${open} motion${open === 1 ? "" : "s"} in limine not ruled on yet.` });
    if (!s.theory) out.push({ level: "warning", text: "Write the theory of the case: a few sentences on what happened and why you should win." });
    return out;
  }

  const slot = t => `<span style="background:#ffff99">[${esc(t)}]</span>`;
  const para = t => `<p style="text-indent:0.5in">${t}</p>`;
  const multi = t => esc(t).split(/\n{2,}/).map(p => para(p.replace(/\n/g, "<br>"))).join("");
  const heading = (n, t) => `<h3 style="text-align:center;font-size:12pt;margin:18pt 0 6pt">${n}. ${esc(t)}</h3>`;
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

  function proofOf(e) {
    const parts = [];
    if (e.admissions.length) parts.push(`Admitted: ${e.admissions.map(esc).join("; ")}.`);
    if (e.exhibits.length) parts.push(`Exhibits: ${e.exhibits.map(esc).join("; ")}.`);
    if (e.facts.length) parts.push(`Facts: ${e.facts.map(esc).join("; ")}.`);
    if (e.discovery.length) parts.push(`Discovery: ${e.discovery.map(esc).join("; ")}.`);
    if (!parts.length) parts.push(slot("No proof in the record yet: connect evidence on the case board"));
    if (e.against.length) parts.push(`Expected dispute: ${e.against.map(esc).join("; ")}.`);
    return parts.join(" ");
  }

  /** The brief's body (the court header, caption and signature come from the page) */
  function body(caseData, { filer = "" } = {}) {
    const d = gather(caseData), s = state(caseData);
    const who = esc(filer || "The party filing this brief");
    const sections = [];
    sections.push(["Introduction", (s.theory ? multi(s.theory) : para(slot("The theory of the case: a few sentences on what happened and why you should win")))
      + para(`${who} submits this trial brief to set out the claims to be tried, the evidence that will prove each element, the witnesses and exhibits, and the issues the Court may need to decide.`)]);
    sections.push(["The claims and the proof of each element", d.claims.length ? d.claims.map(c => `<p><strong>${esc(c.label)}: ${esc(c.title)}</strong></p>`
      + (c.elements.length ? `<ol>${c.elements.map(e => `<li><strong>${esc(e.text)}</strong>${e.status === "admitted" ? " (admitted)" : ""}. ${proofOf(e)}</li>`).join("")}</ol>`
        : para(slot("The elements of this claim")))).join("") : para(slot("The claims to be tried"))]);
    if (d.stipulations.length) sections.push(["Stipulated facts", para("The parties have agreed to the following facts" + (d.stipulations.some(x => !x.signed) ? " (those marked proposed are not yet signed)" : "") + ":")
      + `<ol>${d.stipulations.map(x => `<li>${esc(x.text)}${x.signed ? "" : " (proposed)"}</li>`).join("")}</ol>`]);
    sections.push(["Witnesses", d.witnesses.length ? `<ol>${d.witnesses.map(w => `<li>${esc(w)}</li>`).join("")}</ol>` : para(slot("The witnesses who will testify"))]);
    sections.push(["Exhibits", d.exhibits.length ? `<ol style="list-style:none;padding-left:0.5in">${d.exhibits.map(x => `<li>${esc(x.label)}: ${esc(x.description)}</li>`).join("")}</ol>` : para(slot("The trial exhibit list"))]);
    if (d.limine.length) sections.push(["Evidentiary issues", `<ol>${d.limine.map(m => `<li>${esc(m.what)} (motion in limine ${esc(m.id)}: ${esc(m.ruling)}).</li>`).join("")}</ol>`]);
    sections.push(["Issues of law", s.issuesOfLaw ? multi(s.issuesOfLaw) : para(slot("Any legal questions the Court may need to decide, with the authority for each"))]);
    if (d.instructions.length) sections.push(["Proposed jury instructions", para(`${who} asks that the jury be instructed on each claim and its elements:`)
      + `<ol>${d.instructions.map(i => `<li>${esc(i.label)}: ${esc(i.title)}${i.elements.length ? ` (${i.elements.map(esc).join("; ")})` : ""}</li>`).join("")}</ol>`]);
    if (d.damages) sections.push(["Damages", para(`The evidence will show damages of ${esc(d.damages.total)}: ${d.damages.byCategory.map(c => `${esc(c.category)}, ${esc(c.amount)}`).join("; ")}.`)]);
    sections.push(["Conclusion", s.relief ? multi(s.relief) : para(`${who} asks the Court to ${slot("the relief you ask for")}.`)]);
    return sections.map(([t, html], i) => heading(ROMAN[i] || i + 1, t) + html).join("");
  }

  return { CHECK, FIELDS, state, set, gather, gaps, body };
});
