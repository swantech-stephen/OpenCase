// Probation conditions and early termination (#1062). Keeps the case, the term and end date, the officer, each
// condition with progress (hours, classes, money paid), check-ins, and violation notices and hearings; flags what's
// coming up, conditions behind schedule, the balance owed, and when early termination may be possible under the rule
// the user enters; drafts a compliance summary, a letter to the officer and an outline of a motion for early
// termination.
//
//   caseData.probation = { caseNumber, court, county, sentencedOn, termMonths, endsOn, officer, officerContact,
//     earlyMonths, earlyRule, conditions: [{ id: K1, kind, what, needed, done, dueOn }], checkIns: [{ id: V1, on, done, note }],
//     violations: [{ id: X1, noticeOn, what, hearingOn, result }], state, docs: [uid] }
//   For a money condition, needed and done are cents.
//
// Pure logic with no DOM code, shared by the browser (window.Probation) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Probation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const [y, m, day] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1, 12)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0, 12)).getUTCDate(); t.setUTCDate(Math.min(day, last)); return t.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? n : NaN; };

  const KINDS = { service: "Community service (hours)", classes: "Classes or treatment (sessions)", money: "Fees, fines or restitution ($)", testing: "Drug or alcohol testing", "no-contact": "No contact order", travel: "Travel limits", other: "Other" };
  const COUNTED = { service: "hours", classes: "sessions", money: "$" };
  const DATES = ["sentencedOn", "endsOn"];
  const TEXT = ["caseNumber", "court", "county", "officer", "officerContact", "earlyRule"];
  const TAG = "probation";

  const amount = (kind, v) => (kind === "money" ? Math.round((num(v) || 0) * 100) : Math.round((num(v) || 0) * 100) / 100);
  function read(caseData) {
    const t = caseData && caseData.probation && typeof caseData.probation === "object" ? caseData.probation : {};
    const out = { termMonths: Number.isInteger(t.termMonths) && t.termMonths > 0 ? t.termMonths : 0, earlyMonths: Number.isInteger(t.earlyMonths) && t.earlyMonths > 0 ? t.earlyMonths : 0,
      state: str(t.state).toUpperCase().slice(0, 2),
      conditions: (Array.isArray(t.conditions) ? t.conditions : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", what: str(x.what), needed: Number(x.needed) > 0 ? Number(x.needed) : 0, done: Number(x.done) > 0 ? Number(x.done) : 0, dueOn: date(x.dueOn), met: !!x.met })),
      checkIns: (Array.isArray(t.checkIns) ? t.checkIns : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), done: !!x.done, note: str(x.note) })),
      violations: (Array.isArray(t.violations) ? t.violations : []).filter(x => x && x.id).map(x => ({ id: str(x.id), noticeOn: date(x.noticeOn), what: str(x.what), hearingOn: date(x.hearingOn), result: str(x.result) })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.probation = t; return t; };
  const badDate = (f, keys) => keys.find(k => k in f && str(f[k]) && !ISO.test(str(f[k])));

  function set(caseData, f = {}) {
    const t = read(caseData), bd = badDate(f, DATES); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    for (const k of ["termMonths", "earlyMonths"]) if (k in f) { if (str(f[k]) === "") { t[k] = 0; continue; } const n = Number(f[k]); if (!Number.isInteger(n) || n < 1 || n > 600) return { error: `${k} is a whole number of months.` }; t[k] = n; }
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of [...TEXT, ...DATES]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function addCondition(caseData, f = {}) {
    if (f.kind && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if (!str(f.what) && !f.kind) return { error: "Describe the condition." };
    if (badDate(f, ["dueOn"])) return { error: "dueOn should be YYYY-MM-DD." };
    const kind = f.kind || "other";
    if (COUNTED[kind] && "needed" in f && str(f.needed) !== "" && Number.isNaN(num(f.needed))) return { error: "needed is a number." };
    const t = read(caseData), x = { id: nextId(t.conditions, "K"), kind, what: str(f.what) || KINDS[kind], needed: COUNTED[kind] ? amount(kind, f.needed) : 0, done: COUNTED[kind] ? amount(kind, f.done) : 0, dueOn: date(f.dueOn), met: false };
    t.conditions.push(x); save(caseData, t); return { condition: x };
  }
  /** Adds progress (hours, sessions or dollars) to a counted condition, or marks any condition met */
  function progress(caseData, id, f = {}) {
    const t = read(caseData), x = t.conditions.find(y => y.id === id); if (!x) return { error: `No condition ${id}.` };
    if ("add" in f) { if (!COUNTED[x.kind]) return { error: `${id} isn't counted; mark it met instead.` }; const n = num(f.add); if (Number.isNaN(n) || !n) return { error: "add is a positive number." }; x.done += amount(x.kind, n); }
    if ("met" in f) x.met = !!f.met;
    if ("dueOn" in f) { if (badDate(f, ["dueOn"])) return { error: "dueOn should be YYYY-MM-DD." }; x.dueOn = date(f.dueOn); }
    save(caseData, t); return { condition: x };
  }
  function addCheckIn(caseData, f = {}) {
    if (!ISO.test(str(f.on))) return { error: "Enter the check-in date (YYYY-MM-DD)." };
    const t = read(caseData), x = { id: nextId(t.checkIns, "V"), on: str(f.on), done: !!f.done, note: str(f.note) };
    t.checkIns.push(x); t.checkIns.sort((a, b) => a.on.localeCompare(b.on)); save(caseData, t); return { checkIn: x };
  }
  function markCheckIn(caseData, id, done = true) { const t = read(caseData), x = t.checkIns.find(y => y.id === id); if (!x) return { error: `No check-in ${id}.` }; x.done = !!done; save(caseData, t); return { checkIn: x }; }
  function addViolation(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the violation notice says." };
    const bd = badDate(f, ["noticeOn", "hearingOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    const t = read(caseData), x = { id: nextId(t.violations, "X"), noticeOn: date(f.noticeOn), what: str(f.what), hearingOn: date(f.hearingOn), result: str(f.result) };
    t.violations.push(x); save(caseData, t); return { violation: x };
  }
  function updateViolation(caseData, id, f = {}) {
    const t = read(caseData), x = t.violations.find(y => y.id === id); if (!x) return { error: `No violation ${id}.` };
    const bd = badDate(f, ["noticeOn", "hearingOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    for (const k of ["noticeOn", "hearingOn"]) if (k in f) x[k] = date(f[k]); for (const k of ["what", "result"]) if (k in f) x[k] = str(f[k]);
    save(caseData, t); return { violation: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.conditions.length + t.checkIns.length + t.violations.length;
    for (const k of ["conditions", "checkIns", "violations"]) t[k] = t[k].filter(x => x.id !== id);
    if (n === t.conditions.length + t.checkIns.length + t.violations.length) return { error: `No entry ${id}.` }; save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  const show = (x, v) => (x.kind === "money" ? money(v) : `${v} ${COUNTED[x.kind]}`);
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const endsOn = t.endsOn || (t.sentencedOn && t.termMonths ? addMonths(t.sentencedOn, t.termMonths) : "");
    const earlyOn = t.sentencedOn && t.earlyMonths ? addMonths(t.sentencedOn, t.earlyMonths) : "";
    const conditions = t.conditions.map(x => {
      const counted = !!COUNTED[x.kind] && x.needed > 0, met = x.met || (counted && x.done >= x.needed);
      const due = x.dueOn || endsOn, start = t.sentencedOn;
      const pace = !met && counted && start && due && today > start ? Math.min(1, Math.max(0, days(start, today) / Math.max(1, days(start, due)))) : 0;
      const behind = !met && counted && pace > 0 && x.done / x.needed + 0.1 < pace;
      return { ...x, counted, met, left: counted ? Math.max(0, x.needed - x.done) : 0, pct: counted ? Math.min(100, Math.round(x.done / x.needed * 100)) : met ? 100 : 0, behind, overdue: !met && !!x.dueOn && today > x.dueOn, label: counted ? `${show(x, x.done)} of ${show(x, x.needed)}` : met ? "Met" : "Ongoing" };
    });
    const owed = conditions.filter(x => x.kind === "money").reduce((s, x) => s + x.left, 0);
    const elapsed = t.sentencedOn && endsOn ? Math.min(100, Math.max(0, Math.round(days(t.sentencedOn, today) / Math.max(1, days(t.sentencedOn, endsOn)) * 100))) : 0;
    return { endsOn, earlyOn, conditions, owed, elapsed, missed: t.checkIns.filter(x => !x.done && x.on < today).length, nextCheckIn: t.checkIns.find(x => !x.done && x.on >= today) || null,
      openViolations: t.violations.filter(x => !x.result) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    for (const v of A.openViolations) out.push(`Violation notice${v.noticeOn ? ` of ${v.noticeOn}` : ""}${v.hearingOn ? `, hearing ${v.hearingOn}` : ""}: talk to your lawyer or the public defender's office right away. You may have a right to a lawyer at a violation hearing; go to every hearing.`);
    if (A.nextCheckIn && A.nextCheckIn.on <= addDays(today, 7)) out.push(`Next check-in: ${A.nextCheckIn.on}.`);
    if (A.missed) out.push(`${A.missed} past check-in${A.missed === 1 ? " isn't" : "s aren't"} marked done. If you missed one, contact your officer now and keep a record of what you said.`);
    for (const x of A.conditions) {
      if (x.overdue) out.push(`${x.what} was due ${x.dueOn} and isn't finished (${x.label}). Tell your officer before it becomes a violation, and ask about more time.`);
      else if (x.behind) out.push(`${x.what} is behind schedule: ${x.label}. ${x.dueOn ? `Due ${x.dueOn}.` : A.endsOn ? `Probation ends ${A.endsOn}.` : ""}`.trim());
    }
    if (A.owed) out.push(`Balance owed on fees, fines or restitution: ${money(A.owed)}. If you can't pay, ask the court or your officer about a payment plan or a hearing on your ability to pay; don't just stop paying.`);
    if (A.earlyOn) out.push(A.earlyOn <= today ? `Under the rule you entered${t.earlyRule ? ` (${t.earlyRule})` : ""}, you may be able to ask the court to end probation early now. Finishing the conditions and paying the balance first usually helps.` : `Under the rule you entered${t.earlyRule ? ` (${t.earlyRule})` : ""}, early termination may be possible from ${A.earlyOn}.`);
    else out.push(`Many states let people ask the court to end probation early after part of the term with good compliance. Look up ${t.state ? `${t.state}'s` : "your state's"} rule and enter when it allows.`);
    if (t.conditions.some(x => x.kind === "travel")) out.push("Get permission from your officer in writing before you travel outside the area your conditions allow.");
    out.push("Keep receipts, sign-in sheets, class certificates and test results; they're the proof of your compliance.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone]`);
  const caseLine = t => `${t.caseNumber ? `Case ${esc(t.caseNumber)}` : "[case number]"}${t.court ? `, ${esc(t.court)}` : ""}`;
  const condList = A => `<ul>${A.conditions.map(x => `<li>${esc(x.what)}: ${esc(x.label)}${x.met ? " (complete)" : ""}</li>`).join("") || "<li>[conditions]</li>"}</ul>`;
  function summaryHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return `<h3>Probation compliance summary</h3>` + p(`${esc(name) || "[your name]"}. ${caseLine(t)}. Sentenced ${t.sentencedOn ? longDate(t.sentencedOn) : "[date]"}${A.endsOn ? `; probation ends ${longDate(A.endsOn)}` : ""}${A.elapsed ? ` (${A.elapsed}% of the term served)` : ""}.`)
      + p("Conditions:") + condList(A)
      + p(`Check-ins: ${t.checkIns.filter(x => x.done).length} kept${A.missed ? `, ${A.missed} not marked done` : ""}.`)
      + p(t.violations.length ? `Violation notices: ${t.violations.map(v => `${v.noticeOn || "[date]"}: ${esc(v.what)}${v.result ? ` (${esc(v.result)})` : ""}`).join("; ")}.` : "No violation notices.")
      + p(`As of ${longDate(today)}.`);
  }
  function officerLetterHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(t.officer) || "[probation officer]"}`) + p(`Re: ${caseLine(t)}, ${esc(name) || "[your name]"}`)
      + p(`I am writing to update you on my progress and to ask whether you would support a request to end my probation early${A.earlyOn ? ` (I understand it may be possible from ${longDate(A.earlyOn)})` : ""}.`)
      + p("Where I stand on my conditions:") + condList(A)
      + p(`${A.owed ? `I still owe ${money(A.owed)} and am paying on it.` : "My fees, fines and restitution are paid."} I have kept ${t.checkIns.filter(x => x.done).length} check-in${t.checkIns.filter(x => x.done).length === 1 ? "" : "s"}.`)
      + p("I can bring receipts, certificates and sign-in sheets. Please let me know what else you need.") + sign(name);
  }
  function earlyTerminationHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    const li = s => `<li>${s}</li>`;
    return `<h3>Outline: motion for early termination of probation</h3><ol>`
      + li(`Caption: ${caseLine(t)}${t.county ? `, ${esc(t.county)} County` : ""}.`)
      + li(`The rule: ${t.earlyRule ? esc(t.earlyRule) : `[the ${t.state || "state"} statute or rule allowing early termination]`}${A.earlyOn ? `; eligible from ${longDate(A.earlyOn)}` : ""}.`)
      + li(`The sentence: ${t.termMonths ? `${t.termMonths} months` : "[term]"} from ${t.sentencedOn ? longDate(t.sentencedOn) : "[date]"}${A.endsOn ? `, ending ${longDate(A.endsOn)}` : ""}; ${A.elapsed}% served.`)
      + li(`Compliance: ${A.conditions.map(x => `${esc(x.what)} (${esc(x.label)})`).join("; ") || "[conditions]"}.`)
      + li(`Check-ins kept: ${t.checkIns.filter(x => x.done).length}. ${t.violations.length ? `Violations: ${t.violations.map(v => `${esc(v.what)}${v.result ? ` (${esc(v.result)})` : ""}`).join("; ")}.` : "No violations."}`)
      + li("Why ending it now serves the purpose of probation: [work, family, treatment completed, stable housing].")
      + li(`Attach: proof of each condition; ${t.officer ? `${esc(t.officer)}'s` : "the officer's"} position if supportive; a proposed order.`)
      + li("Serve the prosecutor and ask the clerk how to set a hearing.") + `</ol>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    const base = { type: "deadline", kind: "probation", servedOn: "", method: "", count: 1, done: false };
    for (const c of t.checkIns) if (!c.done && c.on >= today) out.push({ ...base, id: `prob-check-${c.id}`, title: `Probation check-in${t.officer ? ` with ${t.officer}` : ""}`, due: c.on, rule: "Scheduled check-in", steps: ["Go on time; bring proof of progress on your conditions."] });
    for (const v of A.openViolations) if (v.hearingOn) out.push({ ...base, id: `prob-hearing-${v.id}`, title: `Probation violation hearing: ${v.what}`, due: v.hearingOn, rule: "Hearing date on the notice", steps: ["Talk to your lawyer or the public defender before the hearing.", "Bring proof of compliance."], servedOn: v.noticeOn });
    for (const x of A.conditions) if (!x.met && x.dueOn) out.push({ ...base, id: `prob-cond-${x.id}`, title: `Probation condition due: ${x.what}`, due: x.dueOn, rule: "Due date in your conditions", steps: [x.counted ? `${x.label} so far.` : "Finish it and get proof."] });
    if (A.earlyOn && A.earlyOn >= today) out.push({ ...base, id: "prob-early", title: "Early termination of probation may be possible", due: A.earlyOn, rule: t.earlyRule || "The rule you entered", steps: ["Ask your officer for support and file the motion."] });
    if (A.endsOn && A.endsOn >= today) out.push({ ...base, id: "prob-ends", title: "Probation ends", due: A.endsOn, rule: t.endsOn ? "End date you entered" : `${t.termMonths} months from sentencing`, steps: ["Ask for written confirmation that probation is complete."] });
    return out;
  }

  return { KINDS, COUNTED, TAG, read, set, addCondition, progress, addCheckIn, markCheckIn, addViolation, updateViolation, remove, attachDocs, analysis, warnings, summaryHtml, officerLetterHtml, earlyTerminationHtml, deadlineEntries, addMonths, money };
});
