// Retirement plan benefits claim (#1034): employers sometimes keep 401(k) deferrals withheld from pay without depositing
// them, skip the match, or mis-figure a pension, and plans covered by ERISA require a written claim and an internal
// appeal before court. Keeps the plan (employer, name, kind, administrator), the plan documents request, each pay
// period P1.. (withheld from pay, deposited, match expected and deposited), the claim and its decision, the appeal,
// and documents (exhibits). Flags deferrals or match not deposited, a documents request unanswered after 30 days, a
// denial that doesn't cite the plan terms, and the appeal window (60 days after a denial for a pension plan, 180 for
// a 401(k)-type plan in this tracker unless the denial letter says otherwise). Drafts a plan documents request, a
// benefit claim and an appeal.
//
//   caseData.retirementPlan = { employer, plan, kind, administrator, requestedOn, received, periods: [{ id, period,
//     withheld, deposited, match, matchPaid }], claimOn, claimFor, decision, decidedOn, citesTerms, appealDays,
//     appealOn, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.RetirementPlan) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RetirementPlan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH = /^\d{4}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };

  const KINDS = { "401k": "401(k) or 403(b)", pension: "Pension (defined benefit)", other: "Other retirement plan" };
  const DECISIONS = { none: "No decision yet", approved: "Approved", partial: "Partly approved", denied: "Denied" };
  const TAG = "retirement-plan";
  const DOCS_DAYS = 30;
  const NEAR = 21;
  const defaultAppealDays = kind => (kind === "pension" ? 60 : 180);

  function read(caseData) {
    const t = caseData && caseData.retirementPlan && typeof caseData.retirementPlan === "object" ? caseData.retirementPlan : {};
    return { employer: str(t.employer), plan: str(t.plan), kind: KINDS[t.kind] ? t.kind : "401k", administrator: str(t.administrator),
      requestedOn: date(t.requestedOn), received: t.received === true,
      periods: (Array.isArray(t.periods) ? t.periods : []).filter(x => x && x.id).map(x => ({ id: str(x.id), period: MONTH.test(str(x.period)) ? str(x.period) : "", withheld: stored(x.withheld), deposited: stored(x.deposited), match: stored(x.match), matchPaid: stored(x.matchPaid) })),
      claimOn: date(t.claimOn), claimFor: str(t.claimFor), decision: DECISIONS[t.decision] ? t.decision : "none", decidedOn: date(t.decidedOn), citesTerms: t.citesTerms === true,
      appealDays: whole(t.appealDays), appealOn: date(t.appealOn), docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.retirementPlan = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["requestedOn", "claimOn", "decidedOn", "appealOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if ("decision" in f && str(f.decision) && !DECISIONS[f.decision]) return { error: `decision is one of ${Object.keys(DECISIONS).join(", ")}.` };
    for (const k of ["employer", "plan", "administrator", "requestedOn", "claimOn", "claimFor", "decidedOn", "appealOn"]) if (k in f) t[k] = str(f[k]);
    if ("kind" in f) t.kind = str(f.kind) || "401k";
    if ("decision" in f) t.decision = str(f.decision) || "none";
    for (const k of ["received", "citesTerms"]) if (k in f) t[k] = yes(f[k]);
    if ("appealDays" in f) t.appealDays = whole(f.appealDays);
    return { record: save(caseData, t) };
  }
  function addPeriod(caseData, f = {}) {
    if (!MONTH.test(str(f.period))) return { error: "period should be YYYY-MM (the month of the paycheck)." };
    const t = read(caseData), x = { id: nextId(t.periods, "P"), period: str(f.period), withheld: dollars(f.withheld), deposited: dollars(f.deposited), match: dollars(f.match), matchPaid: dollars(f.matchPaid) };
    if (!x.withheld && !x.match) return { error: "Enter what was withheld from pay or the match you were owed." };
    t.periods.push(x); save(caseData, t); return { item: x };
  }
  function updatePeriod(caseData, id, f = {}) {
    const t = read(caseData), x = t.periods.find(y => y.id === id);
    if (!x) return { error: `No pay period ${id}.` };
    if ("period" in f && !MONTH.test(str(f.period))) return { error: "period should be YYYY-MM." };
    if ("period" in f) x.period = str(f.period);
    for (const k of ["withheld", "deposited", "match", "matchPaid"]) if (k in f) x[k] = dollars(f[k]);
    save(caseData, t); return { item: x };
  }
  function removePeriod(caseData, id) {
    const t = read(caseData), n = t.periods.length;
    t.periods = t.periods.filter(y => y.id !== id);
    if (t.periods.length === n) return { error: `No pay period ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.periods.map(x => ({ id: x.id, missing: Math.max(0, x.withheld - x.deposited), matchMissing: Math.max(0, x.match - x.matchPaid) }));
    const missing = rows.reduce((s, r) => s + r.missing, 0), matchMissing = rows.reduce((s, r) => s + r.matchMissing, 0);
    const docsDue = t.requestedOn && !t.received ? addDays(t.requestedOn, DOCS_DAYS) : "";
    const adverse = t.decision === "denied" || t.decision === "partial";
    const days = t.appealDays || defaultAppealDays(t.kind), appealBy = adverse && t.decidedOn && !t.appealOn ? addDays(t.decidedOn, days) : "";
    return { rows, missing, matchMissing, docsDue, docsLate: !!docsDue && today > docsDue, adverse, appealDays: days, appealBy,
      appealNear: !!appealBy && today <= appealBy && Math.round((Date.parse(appealBy) - Date.parse(today)) / 86400000) <= NEAR, appealMissed: !!appealBy && today > appealBy,
      noTerms: adverse && !t.citesTerms };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.employer || !t.plan) out.push("Enter the employer, the plan's name and who runs it (the plan administrator is named in the summary plan description).");
    if (A.missing) out.push(`${money(A.missing)} withheld from pay wasn't deposited (${A.rows.filter(r => r.missing).map(r => r.id).join(", ")}). Money withheld for the plan belongs to the plan; the Department of Labor (EBSA) takes complaints about late or missing deposits.`);
    if (A.matchMissing) out.push(`${money(A.matchMissing)} in match not deposited (${A.rows.filter(r => r.matchMissing).map(r => r.id).join(", ")}). Check the match formula in the summary plan description.`);
    if (!t.requestedOn) out.push("Ask the plan administrator in writing for the plan documents (summary plan description, plan document, your statements). They have 30 days to send them.");
    else if (A.docsLate) out.push(`The plan documents you asked for on ${longDate(t.requestedOn)} were due by ${longDate(A.docsDue)}. A court can order a penalty for each day late; write again and keep a copy.`);
    if (A.noTerms) out.push("The decision should say which plan terms it relied on and what's needed to fix the claim. Ask for them and for the claim file.");
    if (A.appealNear) out.push(`Appeal by ${longDate(A.appealBy)} (${A.appealDays} days after the decision). Check the decision letter for the exact deadline; courts usually require this appeal before a lawsuit.`);
    else if (A.appealMissed) out.push(`The appeal window (${A.appealDays} days, ended ${longDate(A.appealBy)}) may have passed. Check the letter; ask the plan whether it will still review.`);
    out.push("The Department of Labor's EBSA helps for free with plan questions and complaints.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, last four of SSN or employee number]")}`);
  const to = t => `${esc(t.administrator) || "[plan administrator]"}, administrator of ${esc(t.plan) || "[plan]"}${t.employer ? ` (${esc(t.employer)})` : ""}`;

  function docsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${to(t)}`) + p("Re: Request for plan documents")
      + p("I am a participant in the plan. Under ERISA section 104(b)(4), please send me within 30 days:")
      + ul(["The current summary plan description and any summaries of material modifications", "The plan document and any amendments", "The latest annual report (Form 5500)", "My account or benefit statements, and the records of contributions deposited for me", "Any documents under which the plan is operated"])
      + sign(name);
  }
  function claimHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), lines = t.periods.filter(x => x.withheld > x.deposited || x.match > x.matchPaid)
      .map(x => `${esc(x.period)}: withheld ${money(x.withheld)}, deposited ${money(x.deposited)}${x.match ? `; match owed ${money(x.match)}, deposited ${money(x.matchPaid)}` : ""}`);
    return p(longDate(today)) + p(`To: ${to(t)}`) + p("Re: Claim for benefits")
      + p(`I make this claim for benefits under the plan${t.claimFor ? `: ${esc(t.claimFor)}` : ""}.`)
      + (lines.length ? p(`Contributions are missing from my account, ${money(A.missing + A.matchMissing)} in all:`) + ul(lines) : "")
      + p("Please decide this claim in writing within the time the plan's claims procedure allows, and if you deny any part, tell me the plan terms you rely on, what else you need, and how to appeal.") + sign(name);
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${to(t)}`) + p(`Re: Appeal of the decision${t.decidedOn ? ` of ${longDate(t.decidedOn)}` : ""}`)
      + p(`I appeal the decision on my claim${t.claimOn ? ` of ${longDate(t.claimOn)}` : ""}${t.claimFor ? ` for ${esc(t.claimFor)}` : ""}.`)
      + p("Please send me, free of charge, copies of all documents, records and other information relevant to my claim, including the plan terms relied on.")
      + p("The reasons the decision is wrong: [reasons, with the plan terms and records that support them].")
      + p("Please consider everything I submit with this appeal, whether or not it was before you the first time.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.appealBy) out.push({ id: "rpl-appeal", type: "deadline", kind: "retirement-plan", title: `Appeal the plan's decision${t.plan ? ` (${t.plan})` : ""}`, due: A.appealBy,
      rule: `${A.appealDays} days after the decision (check the letter)`, steps: ["Send the appeal in writing with the reasons and records.", "Keep proof of when it was sent."], servedOn: t.decidedOn, method: "", count: 1, done: false });
    if (A.docsDue) out.push({ id: "rpl-documents", type: "deadline", kind: "retirement-plan", title: "Plan documents due from the administrator", due: A.docsDue,
      rule: "30 days after a written request (ERISA 502(c)(1))", steps: ["If nothing comes, write again and keep a copy."], servedOn: t.requestedOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, DECISIONS, TAG, read, set, addPeriod, updatePeriod, removePeriod, attachDocs, analysis, warnings, docsHtml, claimHtml, appealHtml, deadlineEntries, money };
});
