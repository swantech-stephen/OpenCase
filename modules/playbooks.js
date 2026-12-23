// Playbooks: fixed sequences of the app's own tools that work the whole case and end in one brief.
// The order is set here, in code, not chosen by the model, so a small self-hosted model only ever does one narrow
// step at a time (split this testimony, find this response), which is where small models are reliable. Each step
// is a tool a person can also press as a button; steps that suggest changes leave them for the person to accept.
// Pure (no DOM): the runner is run-playbook.js, and tests load this with require().
//
//   Playbooks.list() / byId(id) / find(idOrName) / plan(id, caseData, { ai, values }) -> steps with why any is skipped
//   Playbooks.setCustom(routines) -> adds the person's recorded routines (routines.js) to the list
//   Playbooks.line(step, outcome) -> the brief's line for a finished step / brief(id, rows) -> text
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Playbooks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const arr = v => (Array.isArray(v) ? v : []);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
  // Sibling shared modules: require() in Node, the window namespace in the browser
  const need = (name, path) => (typeof module === "object" && module.exports ? require(path) : self[name]);
  const safeCount = fn => { try { return fn(); } catch { return 0; } };

  // step: { id, label, tool, args, ai (needs a model), needs (a key of facts()), none (said when skipped),
  //         batch { from, arg, size } (numbers to work through, a few per call), review { label, fn | tab } }
  const PLAYBOOKS = [
    {
      id: "brief", label: "Where things stand", ai: false,
      description: "Reads the case and tells you what's due, what's waiting on you and where the other side's discovery falls short. Changes nothing and needs no AI.",
      steps: [
        { id: "next", label: "What to do next", tool: "whats_next", args: {}, review: { label: "Overview", tab: "overview" } },
        { id: "deadlines", label: "Deadlines", tool: "list_deadlines", args: {}, review: { label: "Deadlines", fn: "openDeadlines" } },
        { id: "needs", label: "What the case still needs", tool: "get_action_items", args: {}, review: { label: "Overview", tab: "overview" } },
        { id: "deficient", label: "Their discovery responses that fall short", tool: "list_deficiencies", args: { deficientOnly: true }, needs: "ourDiscovery", none: "No discovery of ours to check yet.", review: { label: "Discovery deficiencies", fn: "openDeficiencies" } }
      ]
    },
    {
      id: "fill", label: "Fill in what's missing", ai: true,
      description: "Splits your testimony into atomic facts, searches the documents for every missing response, and checks the case against what was filed. Everything it finds waits for you to accept.",
      steps: [
        { id: "atomize", label: "Split testimony into atomic facts", tool: "atomize_testimony", args: { all: true }, ai: true, needs: "testimonyToSplit", none: "No testimony waiting to be split.", review: { label: "Chronology", tab: "chronology" } },
        { id: "find-admissions", label: "Find responses to our facts and requests for admission", tool: "find_responses", args: { kind: "admissions" }, ai: true, needs: "documents", none: "No documents to search yet.", batch: { from: "findResponseNumbers", arg: "admissions", size: 20 }, review: { label: "Chronology", tab: "chronology" } },
        { id: "find-interrogatories", label: "Find answers to interrogatories", tool: "find_responses", args: { kind: "interrogatories" }, ai: true, needs: "documents", none: "No documents to search yet.", batch: { from: "findResponseNumbers", arg: "interrogatories", size: 20 }, review: { label: "Discovery", tab: "discovery" } },
        { id: "find-requests", label: "Find responses to requests for production", tool: "find_responses", args: { kind: "documentRequests" }, ai: true, needs: "documents", none: "No documents to search yet.", batch: { from: "findResponseNumbers", arg: "documentRequests", size: 20 }, review: { label: "Discovery", tab: "discovery" } },
        { id: "filings", label: "Check the case against what was filed", tool: "check_filings", args: {}, ai: true, needs: "documents", none: "No filed documents to check against yet.", review: { label: "Check against filings", fn: "openFilingCheck" } }
      ]
    },
    {
      id: "prefile", label: "Before you file or produce", ai: false,
      description: "Looks for personal information to black out and documents that may be privileged, so nothing goes out that shouldn't. Changes nothing and needs no AI.",
      steps: [
        { id: "pii", label: "Personal information to black out", tool: "find_personal_info", args: {}, needs: "documents", none: "No documents to scan yet.", review: { label: "Find personal info", fn: "openPiiScan" } },
        { id: "privilege", label: "Documents that may be privileged", tool: "check_privilege", args: { open_only: true }, needs: "documents", none: "No documents to check yet.", review: { label: "Privilege check", fn: "openPrivilegeScreen" } },
        { id: "deadlines", label: "Deadlines", tool: "list_deadlines", args: {}, review: { label: "Deadlines", fn: "openDeadlines" } }
      ]
    },
    {
      id: "trial", label: "Get ready for a hearing or trial", ai: true,
      description: "Builds prep cards for your next hearing, looks for contradictions in what the other side has said, and checks what each exhibit needs before it can be admitted.",
      steps: [
        { id: "deadlines", label: "Deadlines", tool: "list_deadlines", args: {}, review: { label: "Deadlines", fn: "openDeadlines" } },
        { id: "hearing", label: "Prep cards for the next hearing", tool: "prepare_hearing", args: {}, ai: true, needs: "hearings", none: "No hearing or trial date on the court calendar from today on.", review: { label: "Hearing prep", fn: "openHearingPrep" } },
        { id: "contradictions", label: "Contradictions in what they've said", tool: "find_contradictions", args: {}, ai: true, needs: "theirStatements", none: "No statements from the other side yet: their discovery answers, answer or a transcript.", review: { label: "Find contradictions", fn: "openContradictions" } },
        { id: "foundations", label: "What each exhibit needs to be admitted", tool: "exhibit_foundation", args: {}, needs: "exhibits", none: "No exhibits yet.", review: { label: "Exhibit foundations", fn: "openExhibitFoundations" } }
      ]
    },
    // For a matter that isn't a lawsuit (household, business, farm): the same idea over the records tools (#1380).
    // All four only read; none needs an AI model.
    {
      id: "records-brief", label: "Where my records stand", ai: false, matter: "records",
      description: "Reads your records and tells you what needs you now, what each area holds, which readings nobody has checked, which papers look missing and what is coming due. Changes nothing and needs no AI.",
      steps: [
        { id: "waiting", label: "What needs you now", tool: "waiting_on_you", args: {}, review: { label: "Waiting on you", fn: "openWaitingOnYou" } },
        { id: "overview", label: "What each area holds", tool: "records_overview", args: {}, review: { label: "Records overview", fn: "openRecordsOverview" } },
        { id: "to-check", label: "Readings nobody has checked", tool: "to_check", args: {}, review: { label: "To check", fn: "openToCheck" } },
        { id: "missing", label: "Papers that look missing", tool: "missing_papers", args: {}, review: { label: "Missing papers", fn: "openMissingPapers" } },
        { id: "renewals", label: "Dates and renewals", tool: "renewals", args: {}, review: { label: "Dates and renewals", fn: "openRenewals" } }
      ]
    },
    {
      id: "month-end", label: "Close out the month", ai: false, matter: "records",
      description: "Adds up the month just kept (money, sales, notes, service), then lists the papers that look missing, the readings to check and what is due next. Changes nothing and needs no AI.",
      steps: [
        { id: "month", label: "The month, added up", tool: "month_review", args: {}, argsFor: "closingMonth", review: { label: "This month", fn: "openMonthReview" } },
        { id: "missing", label: "Papers that look missing", tool: "missing_papers", args: {}, review: { label: "Missing papers", fn: "openMissingPapers" } },
        { id: "to-check", label: "Readings nobody has checked", tool: "to_check", args: {}, review: { label: "To check", fn: "openToCheck" } },
        { id: "renewals", label: "Dates and renewals", tool: "renewals", args: {}, review: { label: "Dates and renewals", fn: "openRenewals" } }
      ]
    },
    {
      id: "tax-time", label: "Get ready for tax time", ai: false, matter: "records",
      description: "Gathers the year's records for a preparer, lists the papers that look missing and the readings to check, and shows what is kept and for how long. It gathers records; it gives no tax advice. Changes nothing and needs no AI.",
      steps: [
        { id: "packet", label: "The year's records, gathered", tool: "tax_packet", args: {}, review: { label: "Tax-time packet", fn: "openTaxPacket" } },
        { id: "year", label: "The year, month by month", tool: "year_review", args: {}, argsFor: "taxYear", review: { label: "This year", fn: "openYearReview" } },
        { id: "paper", label: "Money with no paper behind it", tool: "paper_trail", args: {}, argsFor: "taxYear", review: { label: "Paper behind the money", fn: "openPaperTrail" } },
        { id: "missing", label: "Papers that look missing", tool: "missing_papers", args: {}, review: { label: "Missing papers", fn: "openMissingPapers" } },
        { id: "to-check", label: "Readings nobody has checked", tool: "to_check", args: {}, review: { label: "To check", fn: "openToCheck" } },
        { id: "keep", label: "What is kept, and for how long", tool: "keep_or_shred", args: {}, review: { label: "Keep or shred", fn: "openKeepOrShred" } }
      ]
    },
    {
      id: "before-sharing", label: "Before you share papers", ai: false, matter: "records",
      description: "Sorts your papers by kind and looks for personal information to black out before a copy goes to a preparer, a lender, an agency or anyone else. Changes nothing and needs no AI.",
      steps: [
        { id: "sort", label: "Your papers, by kind", tool: "sort_papers", args: {}, needs: "documents", none: "No documents yet.", review: { label: "Sort my papers", fn: "openPaperSort" } },
        { id: "pii", label: "Personal information to black out", tool: "find_personal_info", args: {}, needs: "documents", none: "No documents to scan yet.", review: { label: "Find personal info", fn: "openPiiScan" } }
      ]
    }
  ];

  // Routines the person recorded (routines.js), saved in this browser and set here by record-routine.js
  let custom = [];
  const setCustom = items => { custom = Array.isArray(items) ? items.filter(p => p && p.id && Array.isArray(p.steps)) : []; };
  const all = () => [...PLAYBOOKS, ...custom];
  const list = () => all().map(p => ({ ...p, steps: p.steps.slice() }));
  /** The playbooks a matter is shown: a lawsuit's, or the records ones; the person's own routines always; `all` for both */
  const listFor = (court, { all: both = false } = {}) => list().filter(p => both || p.routine || (p.matter === "records") === !court);
  const byId = id => all().find(p => p.id === id) || null;
  /** A playbook by id or by its name ("my new-evidence routine") */
  const find = wanted => {
    const w = str(wanted).trim().toLowerCase().replace(/^(my|the)\s+/, "").replace(/\s+(routine|playbook)$/, "");
    if (!w) return null;
    return byId(str(wanted).trim()) || all().find(p => p.label.toLowerCase() === w)
      || all().find(p => p.label.toLowerCase().replace(/\s+(routine|playbook)$/, "") === w) || all().find(p => w.length >= 3 && p.label.toLowerCase().includes(w)) || null;
  };

  /** What the case has, for deciding which steps apply */
  function facts(caseData, { today = "" } = {}) {
    const c = caseData || {};
    const timeline = arr(c.timeline);
    const made = new Set(timeline.map(t => t && t.fromTestimony).filter(Boolean));
    const testimonyToSplit = timeline.filter(t => t && t.kind === "testimony" && str(t.event).trim() && !(t.tid && made.has(t.tid)) && !arr(t.atoms).some(a => a.status === "pending")).length;
    const docs = arr(c.documents).length + arr(c.exhibits).length + arr(c.discoveryFiles).length + (c.answer && arr(c.answer.pages).length ? 1 : 0);
    return {
      timeline: timeline.length, testimonyToSplit, documents: docs,
      exhibits: safeCount(() => arr(need("CaseDocs", "./case-documents").exhibits(c)).length) || arr(c.exhibits).length,
      hearings: safeCount(() => need("HearingPrep", "./hearing-prep").hearings(c, { today }).length),
      theirStatements: safeCount(() => need("Contradictions", "./contradictions").statements(c).filter(s => s.side === "theirs").length),
      ourDiscovery: arr(c.interrogatories).length + arr(c.documentRequests).length + timeline.length
    };
  }

  /** The month a month-end run is about: last month during a month's first week, this month after that */
  function closingMonth(today) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(today));
    if (!m) return "";
    if (Number(m[3]) > 7) return `${m[1]}-${m[2]}`;
    const y = Number(m[1]), mo = Number(m[2]);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  }

  /** The steps of a playbook for this case, each with skip: "" or why it won't run */
  function plan(id, caseData, { ai = true, today = "", values = null } = {}) {
    const pb = byId(id);
    if (!pb) return [];
    const f = facts(caseData, { today });
    const R = pb.routine ? need("Routines", "./routines") : null;
    return pb.steps.map(s => {
      let args = s.args, skip = s.ai && !ai ? "Needs an AI model: connect one in AI settings." : s.needs && !f[s.needs] ? (s.none || "Nothing to do.") : "";
      if (R && !skip) {
        const filled = R.fill(s.args, values || {});
        if (filled.error) skip = filled.error; else args = filled.args;
      }
      if (s.argsFor === "closingMonth" && closingMonth(today)) args = { ...args, month: closingMonth(today) };
      // Tax time from January to April is about last year
      if (s.argsFor === "taxYear" && /^\d{4}-\d{2}/.test(str(today))) args = { ...args, year: String(Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) <= 4 ? 1 : 0)) };
      return { ...s, args, skip };
    });
  }

  const SUMMARY = {
    // The records playbooks' steps
    waiting_on_you: r => {
      if (!r || !r.total) return "Nothing is waiting on you.";
      const first = str(r.text).split("\n").map(l => l.replace(/^-\s*/, "").trim()).find(l => l && !/:$/.test(l)) || "";
      return `${plural(r.total, "thing")} waiting on you${r.urgent ? `, ${r.urgent} urgent` : ""}${first ? `. First: ${first.slice(0, 140)}` : "."}`;
    },
    records_overview: r => {
      const areas = arr(r && r.areas), kept = areas.filter(a => a.count > 0), flags = areas.flatMap(a => arr(a.flags).map(f => `${a.label}: ${f}`));
      if (!kept.length) return "Nothing is kept in Records yet.";
      return `${plural(kept.length, "area")} hold records. ${flags.length ? `${plural(flags.length, "flag")}: ${flags.slice(0, 2).join(" ").slice(0, 220)}` : "Nothing flagged."}`;
    },
    to_check: r => (r && r.toCheck ? `${plural(r.toCheck, "reading")} nobody has checked against the page (${plural(r.deadlines || 0, "deadline")}, ${plural(r.amounts || 0, "amount")})${r.disagree ? `; on ${r.disagree} the readers disagree` : ""}.` : "Nothing to check: no reading is waiting."),
    missing_papers: r => {
      const series = arr(r && r.series), gaps = series.filter(x => arr(x.missing).length);
      if (!series.length) return "No pay stubs, utility bills or loan statements have been read yet, so there is nothing to compare.";
      if (!gaps.length) return `Nothing looks missing in ${plural(series.length, "series", "series")}.`;
      return `${plural(gaps.length, "series", "series")} with gaps: ${gaps.slice(0, 2).map(g => `${g.label} (${arr(g.missing).slice(0, 3).join(", ")})`).join("; ").slice(0, 220)}.`;
    },
    renewals: r => {
      const open = arr(r && r.items).filter(i => i && !i.done && i.due).sort((a, b) => str(a.due).localeCompare(str(b.due)));
      return open.length ? `${plural(open.length, "date")} kept. Next: ${open.slice(0, 2).map(i => `${str(i.title)} (${i.due})`).join("; ")}.` : "No dates or renewals are kept yet.";
    },
    paper_trail: r => str(r && r.text).split("\n")[0] + (r && r.suggested ? ` ${r.suggested} could be linked to a page already kept.` : "") +
      (r && Array.isArray(r.serviceCostsNotInMoney) && r.serviceCostsNotInMoney.length ? ` ${r.serviceCostsNotInMoney.length} service cost${r.serviceCostsNotInMoney.length === 1 ? " is" : "s are"} on the equipment log but not in Money.` : ""),
    year_review: r => {
      const lines = str(r && r.text).split("\n");
      return r && r.empty ? `Nothing was kept for ${lines[0] || "the year"}.` : `${lines[0]}: ${lines.slice(1).filter(l => l && !/^\s/.test(l) && !/:$/.test(l)).slice(0, 2).join(" ").slice(0, 240)}`;
    },
    month_review: r => {
      const lines = str(r && r.text).split("\n");
      const head = lines.slice(1).filter(l => l && !/^\s/.test(l)).map(l => l.replace(/[:.]$/, "")).slice(0, 3);
      const look = lines.filter(l => /^\s+-/.test(l)).length;
      return r && r.empty ? `Nothing was kept for ${lines[0] || "this month"}.${look ? ` ${plural(look, "line")} about what is coming or needs a look.` : ""}` : `${lines[0]}: ${head.join("; ").slice(0, 220)}.`;
    },
    whats_next: r => (arr(r && r.steps).length ? `${str(r.stage)}. Next: ${r.steps.slice(0, 3).map(s => str(s.step)).join("; ")}.` : `${str(r && r.stage) || "The case"}: nothing pressing.`),
    list_deadlines: r => {
      const open = arr(r).filter(d => d.status !== "done");
      if (!open.length) return "No open deadlines.";
      const late = open.filter(d => /overdue|ago/i.test(str(d.status)));
      const first = open[0];
      return `${plural(open.length, "open deadline")}${late.length ? `, ${late.length} overdue` : ""}. Soonest: ${first.title}, ${first.due || "date unknown"} (${first.status}).`;
    },
    get_action_items: r => (r && r.total ? `${plural(r.total, "thing")} need${r.total === 1 ? "s" : ""} attention: ${arr(r.items).slice(0, 3).map(i => str(i.title || i.type)).filter(Boolean).join("; ")}.` : "Nothing needs attention right now."),
    list_deficiencies: r => (arr(r && r.rows).length ? `${plural(r.rows.length, "response")} of theirs fall${r.rows.length === 1 ? "s" : ""} short: ${r.rows.slice(0, 4).map(x => `${x.request} (${x.rating})`).join(", ")}${r.rows.length > 4 ? "…" : ""}.` : "None of their responses is rated deficient."),
    find_personal_info: r => (r && r.found ? `${plural(r.found, "item")} of personal information on ${plural(r.pages, "page")} to review before filing or producing.` : "No personal information found by the patterns."),
    find_contradictions: r => (r && r.found ? `${plural(r.found, "new contradiction")} to review${r.failedParts ? ` (${r.failedParts} part${r.failedParts === 1 ? "" : "s"} couldn't be read)` : ""}.` : `No new contradictions found${r && r.open ? `; ${r.open} still open from before` : ""}.`),
    exhibit_foundation: r => {
      const list = arr(r && r.exhibits);
      const short = list.filter(x => arr(x.gaps).length);
      return short.length ? `${plural(short.length, "exhibit")} of ${list.length} still need${short.length === 1 ? "s" : ""} something before it can be admitted: ${short.slice(0, 4).map(x => str(x.label)).filter(Boolean).join(", ")}${short.length > 4 ? "…" : ""}.` : `None of the ${plural(list.length, "exhibit")} is missing a foundation step.`;
    },
    check_privilege: r => (r && r.open ? `${plural(r.open, "exhibit")} may be privileged and ${r.open === 1 ? "is" : "are"} not yet decided: ${arr(r.exhibits).slice(0, 4).map(e => e.exhibit).join(", ")}.` : "No undecided privilege flags.")
  };

  /**
   * The brief's line for a step. outcome: { result, stepText, error, skipped }. attention is true when the
   * person has something to look at.
   */
  function line(step, outcome) {
    const o = outcome || {};
    if (o.skipped) return { text: o.skipped, attention: false, skipped: true };
    const err = o.error || (o.result && typeof o.result === "object" && !Array.isArray(o.result) && o.result.error);
    if (err) return { text: `Couldn't finish: ${str(err).slice(0, 240)}`, attention: true, failed: true };
    const fn = SUMMARY[step.tool];
    let text = "";
    try { text = fn ? fn(o.result) : ""; } catch { text = ""; }
    if (!text) text = str(o.stepText) || (o.result && o.result.note ? str(o.result.note) : "Done.");
    const quiet = /^(No |None |Nothing |.*nothing pressing|.*: nothing new|.*0 found)/i.test(text) || /Every one already has a response/i.test(text);
    return { text, attention: !quiet };
  }

  /** The brief as plain text, for the chat agent and for copying */
  function brief(id, rows) {
    const pb = byId(id);
    const head = pb ? pb.label : "Playbook";
    return [`${head}:`, ...arr(rows).map(r => `- ${r.label}: ${r.text}`)].join("\n");
  }

  return { PLAYBOOKS, setCustom, list, listFor, byId, find, facts, plan, closingMonth, line, brief };
});
