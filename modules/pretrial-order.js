// Pretrial order (#477): the joint pretrial order or pretrial statement many courts require, assembled from what
// the case already has, with what's still missing marked for the person to finish.
//
// Sections: the claims and their elements, the defenses from their answer, stipulated facts, contested issues
// (elements the proof chart shows disputed or unproved), witnesses (People), trial exhibits, deposition testimony
// and an estimate of trial length. A section with nothing behind it says what to add, in brackets, and is listed in
// `missing`. Nothing is made up: issues are worded from the case's own elements; defenses are the ones the answer
// raised.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.PretrialOrder).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PretrialOrder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const stips = () => (isNode ? require("./stipulations") : self.Stipulations);
  const people = () => (isNode ? require("./people") : self.People);
  const trialEx = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const depositions = () => (isNode ? require("./depositions") : self.Depositions);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stripRefs = t => str(t).replace(/#\[[^\]]*\]/g, "").replace(/\s{2,}/g, " ").trim();
  const todo = t => `<p style="background:#fff3bf;padding:2px 6px">[To complete: ${esc(t)}]</p>`;
  const p = t => `<p style="text-indent:0.5in">${t}</p>`;
  const countsOf = cd => (Array.isArray(cd.counts) ? cd.counts : []).filter(c => c && typeof c === "object");
  const lcFirst = t => (t && !/^[A-Z]{2}/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

  /** The affirmative defenses their answer raised, from each count's recorded answer */
  function defenses(caseData) {
    const out = [];
    countsOf(caseData).forEach(c => {
      const m = /Affirmative defenses:\s*([^\n]+)/i.exec(str(c.answer));
      if (m) m[1].split(/;\s*/).map(s => s.trim().replace(/\.$/, "")).filter(Boolean).forEach(d => { if (!out.some(x => x.toLowerCase() === d.toLowerCase())) out.push(d); });
    });
    return out;
  }

  /** Contested issues: elements in dispute or with no proof yet, worded "Whether …" */
  function issues(caseData) {
    let chart = [];
    try { chart = board().proofChart(caseData); } catch { chart = []; }
    const out = [];
    chart.forEach(count => count.elements.forEach(e => {
      if (e.status !== "disputed" && e.status !== "none") return;
      out.push({ count: count.label, text: /^(they|he|she|it|we|the|a|an|[A-Z][a-z]+ (?:was|were|is|did|had|has|owed|breached|knew))\b/i.test(stripRefs(e.text)) ? `Whether ${lcFirst(stripRefs(e.text)).replace(/\.$/, "")}` : `Whether this is proved: ${lcFirst(stripRefs(e.text)).replace(/\.$/, "")}`, status: e.status });
    }));
    return out;
  }

  const witnesses = caseData => {
    const P = people();
    return P ? P.kept(caseData).filter(x => ["Party", "Witness", "Expert"].includes(x.role)) : [];
  };

  /** A rough trial length: half a day to open and close, plus time per witness. Only a starting point. */
  function estimateDays(caseData) {
    const w = witnesses(caseData);
    const hours = 3 + w.reduce((h, x) => h + (x.role === "Expert" ? 2.5 : x.role === "Party" ? 2 : 1), 0);
    return Math.max(1, Math.ceil(hours / 6 * 2) / 2);
  }

  /** The pretrial date on the calendar, if any: the first upcoming entry that mentions it */
  function deadline(caseData, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
    const events = (Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [])
      .filter(e => e && /pre-?trial/i.test(`${e.title} ${e.notes || ""}`) && /^\d{4}-\d{2}-\d{2}/.test(str(e.date)) && str(e.date).slice(0, 10) >= today)
      .sort((a, b) => str(a.date).localeCompare(str(b.date)));
    return events[0] ? { date: str(events[0].date).slice(0, 10), title: str(events[0].title) } : null;
  }

  /** Each section: { id, title, ready, missing, html } */
  function sections(caseData) {
    const counts = countsOf(caseData);
    let chart = [];
    try { chart = board().proofChart(caseData); } catch { chart = []; }
    const defs = defenses(caseData);
    const st = stips() ? stips().list(caseData) : [];
    const iss = issues(caseData);
    const wit = witnesses(caseData);
    const TE = trialEx();
    const exhibits = TE ? TE.list(caseData) : [];
    let depos = [];
    try { depos = depositions().transcripts(caseData); } catch { depos = []; }
    const out = [];

    out.push({ id: "claims", title: "Claims", ready: counts.length > 0, missing: counts.length ? "" : "Add the counts from the complaint.",
      html: counts.length ? counts.map((c, i) => {
        const els = (chart[i] && chart[i].elements) || [];
        return p(`<strong>Count ${i + 1}: ${esc(stripRefs(c.title || c.description) || "Untitled")}.</strong>${els.length ? ` To prove this claim, the party must show: ${els.map(e => esc(stripRefs(e.text).replace(/\.$/, ""))).join("; ")}.` : ""}`);
      }).join("") : todo("the claims, from the complaint") });
    out.push({ id: "defenses", title: "Defenses", ready: defs.length > 0, missing: defs.length ? "" : "Read their answer so its affirmative defenses are recorded, or write them in.",
      html: defs.length ? `<ol>${defs.map(d => `<li>${esc(d)}</li>`).join("")}</ol>` : todo("the defenses raised in the answer") });
    const signedNote = st.some(s => !s.signed) ? p("Stipulations not yet signed by both sides are marked “proposed”.") : "";
    out.push({ id: "stipulations", title: "Stipulated facts", ready: st.length > 0, missing: st.length ? "" : "Add facts both sides agree on (Stipulations).",
      html: st.length ? `${signedNote}<ol>${st.map(s => `<li>${esc(s.text)}${s.signed ? "" : " (proposed)"}</li>`).join("")}</ol>` : todo("facts both sides agree on, or state that there are none") });
    out.push({ id: "issues", title: "Contested issues of fact", ready: iss.length > 0, missing: iss.length ? "" : (chart.some(c => c.elements.length) ? "The proof chart shows no element in dispute: check with the other side what they contest." : "Add the elements of each claim on the case board."),
      html: iss.length ? `<ol>${iss.map(x => `<li>${esc(x.text)} (${esc(x.count)}).</li>`).join("")}</ol>` : todo("the facts still in dispute") });
    out.push({ id: "witnesses", title: "Witnesses", ready: wit.length > 0, missing: wit.length ? "" : "List the people who will testify (People).",
      html: wit.length ? people().witnessListHtml(caseData) : todo("the witnesses each side will call") });
    out.push({ id: "exhibits", title: "Exhibits", ready: exhibits.length > 0, missing: exhibits.length ? "" : "Pick and number the trial exhibits (Trial exhibits).",
      html: exhibits.length ? TE.listHtml(caseData) : todo("the exhibits each side will offer, and any objections to them") });
    out.push({ id: "depositions", title: "Deposition testimony", ready: true, missing: "",
      html: depos.length ? todo(`the pages and lines of deposition testimony to be read at trial (${depos.length} transcript${depos.length === 1 ? "" : "s"} in the case)`) : p("No deposition testimony will be offered.") });
    const days = estimateDays(caseData);
    out.push({ id: "length", title: "Length of trial", ready: wit.length > 0, missing: wit.length ? "" : "The estimate needs the witness list.",
      html: p(`The parties estimate that trial will take about ${days} day${days === 1 ? "" : "s"}.`) + todo("whether the case is tried to a jury or to the judge") });
    return out;
  }

  function readiness(caseData) {
    const s = sections(caseData);
    return { ready: s.filter(x => x.ready).map(x => x.title), missing: s.filter(x => !x.ready).map(x => ({ section: x.title, what: x.missing })), deadline: deadline(caseData) };
  }

  /** The body of the order (caption, title and signatures are added by the screen) */
  function bodyHtml(caseData) {
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    return [p("The parties submit this pretrial order. Once the Court approves it, it governs the trial unless the Court changes it."),
      ...sections(caseData).map((s, i) => `<h3 style="text-align:center">${roman[i]}. ${esc(s.title.toUpperCase())}</h3>${s.html}`)].join("\n");
  }

  return { defenses, issues, witnesses, estimateDays, deadline, sections, readiness, bodyHtml };
});
