// Objections to their exhibits (issue #481): the other side's exhibit list, and for each exhibit the objections a
// person might make (authentication, hearsay, relevance, best evidence, unfair prejudice, not produced in
// discovery), each with the rule and a plain-language reason drawn from the case. Suggestions only: the person
// ticks the ones to make, and the written objections list only those. General information about what the rules
// say, never advice. Pure logic shared by the browser and the tests; the screen is open-exhibit-objections.js.
//
//   caseData.theirExhibits = [{ id, label, description, key (an exhibit in the case, or ""), objections: { [ground]: { on, reason } } }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitObjections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  // The grounds, in the order a court usually takes them, with the federal and Georgia rule
  const GROUNDS = [
    { id: "notProduced", label: "Not produced in discovery", fre: "Fed. R. Civ. P. 37(c)(1)", ga: "O.C.G.A. § 9-11-37",
      plain: "A party that didn't produce a document when it was asked for in discovery may not be allowed to use it at trial, unless the failure was justified or harmless." },
    { id: "auth", label: "Authentication", fre: "Fed. R. Evid. 901", ga: "O.C.G.A. § 24-9-901",
      plain: "They have to show the exhibit is what they say it is, usually through a witness with knowledge of it." },
    { id: "hearsay", label: "Hearsay", fre: "Fed. R. Evid. 802", ga: "O.C.G.A. § 24-8-802",
      plain: "Words said or written outside court, offered to prove they're true, are kept out unless an exception applies." },
    { id: "relevance", label: "Relevance", fre: "Fed. R. Evid. 402", ga: "O.C.G.A. § 24-4-402",
      plain: "Evidence that doesn't make a fact that matters to the case more or less likely is not admissible." },
    { id: "best", label: "Best evidence (original required)", fre: "Fed. R. Evid. 1002", ga: "O.C.G.A. § 24-10-1002",
      plain: "To prove what a writing, recording or photo says, the original is usually needed, though a copy is often allowed unless its accuracy is genuinely questioned." },
    { id: "prejudice", label: "Unfair prejudice, confusion or waste of time", fre: "Fed. R. Evid. 403", ga: "O.C.G.A. § 24-4-403",
      plain: "The court may exclude evidence whose value is substantially outweighed by unfair prejudice, confusing the issues, misleading the jury or wasting time." }
  ];
  const GROUND_IDS = GROUNDS.map(g => g.id);

  /** The rule for a ground in this case's court: { cite, checked } */
  function ruleFor(caseData, id) {
    const g = GROUNDS.find(x => x.id === id);
    if (!g) return { cite: "", checked: false };
    let kind = "other";
    try { kind = need("ExhibitFoundation", "./exhibit-foundation").rules(caseData).id; } catch (_) { /* no court picked */ }
    if (kind === "GA") return { cite: g.ga, checked: false };
    if (kind === "federal") return { cite: g.fre, checked: true };
    return { cite: `[your court's version of ${g.fre}]`, checked: false };
  }

  const list = caseData => {
    if (!Array.isArray(caseData.theirExhibits)) caseData.theirExhibits = [];
    return caseData.theirExhibits;
  };
  const nextId = caseData => `TX${list(caseData).reduce((n, x) => Math.max(n, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1}`;

  /**
   * Reads a pasted exhibit list, one exhibit a line: "D-1 Photo of the fence", "Exhibit 2: Email dated…",
   * "3. Invoice", or a table row with tabs. Returns [{ label, description }]; blank and heading lines are skipped.
   */
  function parseList(text) {
    const out = [];
    for (const raw of str(text).split(/\r?\n/)) {
      const line = raw.replace(/\t+/g, " ").replace(/\s+/g, " ").trim();
      if (!line || /\bexhibit list\b/i.test(line) || /^(?:exhibits?|no\.?|number|description)\b[^a-z0-9]*$/i.test(line)) continue;
      const m = /^((?:[A-Z]{1,4}[-\s]?)?\d+[A-Za-z]?|(?:ex(?:hibit)?\.?|exh\.?)\s*[A-Z]?-?\d+[A-Za-z]?)[.):\s-]+\s*(.+)$/i.exec(line);
      if (m) out.push({ label: m[1].replace(/^(?:ex(?:hibit)?\.?|exh\.?)\s*/i, "").trim(), description: m[2].trim() });
      else if (/[a-z]{3}/i.test(line)) out.push({ label: String(out.length + 1), description: line });
    }
    return out;
  }

  /** Adds exhibits to their list ([{ label, description, key }]); skips ones already listed with the same label */
  function add(caseData, items) {
    const all = list(caseData);
    const added = [];
    for (const it of items || []) {
      const label = str(it.label).trim(), description = clip(it.description, 400);
      if (!label && !description) continue;
      if (label && all.some(x => x.label.toLowerCase() === label.toLowerCase())) continue;
      const row = { id: nextId(caseData), label: label || String(all.length + 1), description, key: str(it.key), objections: {} };
      all.push(row);
      added.push(row);
    }
    return added;
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(x => x.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  /** Sets one objection on an exhibit: { on, reason } (either may be left out to keep it) */
  function setObjection(caseData, id, ground, { on, reason } = {}) {
    const row = list(caseData).find(x => x.id === id || x.label.toLowerCase() === str(id).toLowerCase());
    if (!row || !GROUND_IDS.includes(ground)) return null;
    const cur = (row.objections || (row.objections = {}))[ground] || { on: false, reason: "" };
    row.objections[ground] = { on: on == null ? !!cur.on : !!on, reason: reason == null ? str(cur.reason) : clip(reason, 600) };
    return row;
  }

  const exhibitOf = (caseData, row) => {
    if (!row || !row.key) return null;
    try { return need("CaseDocs", "./case-documents").exhibits(caseData).find(e => e.uid === row.key) || null; } catch (_) { return null; }
  };

  /** Whether they produced it: true, false (linked to an exhibit they didn't produce), or null (can't tell) */
  function produced(caseData, row) {
    if (!row.key) return null;
    let keys = new Set();
    try { keys = need("TheirProduction", "./their-production").producedKeys(caseData); } catch (_) { return null; }
    if (!Array.isArray(caseData.theirProductions) || !caseData.theirProductions.length) return null;
    return keys.has(row.key);
  }

  /**
   * The objections worth considering for one of their exhibits, with a reason from the case:
   * [{ ground, label, cite, checked, plain, reason, strength: "strong" | "consider" }]
   */
  function suggest(caseData, row) {
    const F = need("ExhibitFoundation", "./exhibit-foundation");
    const ex = exhibitOf(caseData, row);
    const type = F.guessType(ex || { name: row.description, userDescription: row.description });
    const T = F.TYPES[type] || F.TYPES.other;
    const out = [];
    const push = (ground, reason, strength = "consider") => {
      const g = GROUNDS.find(x => x.id === ground), r = ruleFor(caseData, ground);
      out.push({ ground, label: g.label, cite: r.cite, checked: r.checked, plain: g.plain, reason, strength });
    };
    const prod = produced(caseData, row);
    if (prod === false) push("notProduced", "Your production log doesn't show them producing this. If you asked for it in discovery, say so and when.", "strong");
    else if (prod === null && Array.isArray(caseData.theirProductions) && caseData.theirProductions.length && !row.key)
      push("notProduced", "It isn't linked to anything in your production log. Link it to the document they produced, or object if they never produced it.");
    const admitted = ex ? F.admissions(caseData, ex) : [];
    if (!admitted.length) push("auth", `As a ${T.label.toLowerCase()}, it needs ${T.steps.map(s => s[1].charAt(0).toLowerCase() + s[1].slice(1)).join("; ")}. Ask who will say so.`, /photo|messages|email|web|recording/.test(type) ? "strong" : "consider");
    if (T.statements) push("hearsay", "It holds statements. If they're the other side's own words offered to prove they're true, hearsay applies unless an exception fits. (Your own statements can usually be used against you.)", type === "business" ? "consider" : "strong");
    if (T.original) push("best", "If its exact contents matter and only a copy or excerpt is offered, ask for the original or the complete recording.");
    push("relevance", "Say how it doesn't bear on any claim or defense, if it doesn't.");
    push("prejudice", "Say what makes it unfairly prejudicial, confusing or a waste of time, if anything does.");
    return out;
  }

  /** The objections ticked on an exhibit, in ground order: [{ ground, label, cite, reason }] */
  function chosen(caseData, row) {
    return GROUND_IDS.filter(g => row.objections && row.objections[g] && row.objections[g].on)
      .map(g => ({ ground: g, label: GROUNDS.find(x => x.id === g).label, cite: ruleFor(caseData, g).cite, reason: str(row.objections[g].reason).trim() }));
  }

  /** Counts for the list: { exhibits, objected, objections, notProduced } */
  function summary(caseData) {
    const all = list(caseData);
    const picks = all.map(r => chosen(caseData, r));
    return { exhibits: all.length, objected: picks.filter(p => p.length).length, objections: picks.reduce((n, p) => n + p.length, 0),
      notProduced: all.filter(r => produced(caseData, r) === false).length };
  }

  /** The body of the written objections, as HTML (caption, signature and certificate are added by the screen) */
  function bodyHtml(caseData, { we = "Plaintiff", they = "Defendant" } = {}) {
    const rows = list(caseData).map(r => ({ r, picks: chosen(caseData, r) })).filter(x => x.picks.length);
    const p = t => `<p style="text-indent:0.5in">${t}</p>`;
    if (!rows.length) return p("[To complete: no objections are ticked yet.]");
    return [
      p(`${esc(we)} objects to the following exhibits on ${esc(they)}'s exhibit list, and reserves the right to make further objections at trial, including to the foundation laid for any exhibit when it is offered.`),
      ...rows.map(({ r, picks }, i) => `<p><strong>${i + 1}. ${esc(they)}'s Exhibit ${esc(r.label)}</strong>${r.description ? `: ${esc(r.description)}` : ""}</p>` +
        picks.map(o => p(`Objection: ${esc(o.label)}${o.cite ? ` (${esc(o.cite)})` : ""}. ${o.reason ? esc(o.reason) : "[To complete: the reason.]"}`)).join(""))
    ].join("\n");
  }

  /** The motion in limine's focus, from the objections ticked as strongest (or all ticked), for the motion builder */
  function limineFocus(caseData) {
    const lines = list(caseData).flatMap(r => chosen(caseData, r).map(o => `Their Exhibit ${r.label}${r.description ? ` (${clip(r.description, 80)})` : ""}: ${o.label}${o.reason ? `, because ${clip(o.reason, 200)}` : ""}`));
    return lines.length ? `Exclude these exhibits of theirs before trial:\n${lines.join("\n")}` : "";
  }

  return { GROUNDS, GROUND_IDS, ruleFor, list, parseList, add, remove, setObjection, produced, suggest, chosen, summary, bodyHtml, limineFocus };
});
