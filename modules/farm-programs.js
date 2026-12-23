// Farm program paperwork (#1087). A farm files acreage reports, program sign-ups, conservation contracts with practice
// deadlines and payment schedules, and loan applications with its county office every year. Keeps each program
// (agency, name, application or contract number, sign-up or report deadline, status, fields), its practices with due
// dates and expected payments, and the payments received; builds a checklist of what the office usually asks for from
// the farm's own records; drafts a cover letter, a request for more time and a request for reconsideration.
// Information and organization only: nothing here says who is eligible or which program to choose.
//
//   caseData.farmPrograms = { office, officeContact, farmNumber, programs: [{ id: G1, agency, name, number, kind, dueOn,
//     status, fieldIds, practices: [{ id: X1, name, dueOn, doneOn, payment (cents) }], payments: [{ id: Y1, on, amount (cents), note }],
//     decisionOn, appealDays, notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.FarmPrograms) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FarmPrograms = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const farmLogs = () => (isNode ? require("./farm-logs") : self.FarmLogs);
  const equipment = () => (isNode ? require("./equipment") : self.Equipment);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const whole = (v, max) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= max ? n : 0; };
  const seqOf = (ids, p) => `${p}${ids.reduce((m, id) => Math.max(m, Number(String(id).slice(1)) || 0), 0) + 1}`;

  const AGENCIES = { fsa: "Farm Service Agency (FSA)", nrcs: "Natural Resources Conservation Service (NRCS)", rma: "Risk Management Agency (RMA)", rd: "Rural Development", state: "State agriculture department", other: "Other" };
  const KINDS = { report: "Acreage or production report", signup: "Program sign-up", contract: "Conservation contract", loan: "Loan application", other: "Other" };
  const STATUS = { planning: "Getting ready", applied: "Applied", approved: "Approved", contract: "Under contract", denied: "Denied", done: "Done" };
  const TAG = "farm-programs";

  const readPr = x => ({ id: str(x.id), name: str(x.name), dueOn: date(x.dueOn), doneOn: date(x.doneOn), payment: stored(x.payment) });
  const readPay = x => ({ id: str(x.id), on: date(x.on), amount: stored(x.amount), note: str(x.note) });
  const readProg = x => ({ id: str(x.id), agency: AGENCIES[x.agency] ? x.agency : "fsa", name: str(x.name), number: str(x.number), kind: KINDS[x.kind] ? x.kind : "signup", dueOn: date(x.dueOn),
    status: STATUS[x.status] ? x.status : "planning", fieldIds: [...new Set((Array.isArray(x.fieldIds) ? x.fieldIds : []).map(str).filter(Boolean))],
    practices: (Array.isArray(x.practices) ? x.practices : []).filter(y => y && y.id).map(readPr), payments: (Array.isArray(x.payments) ? x.payments : []).filter(y => y && y.id).map(readPay),
    decisionOn: date(x.decisionOn), appealDays: whole(x.appealDays, 365), notes: str(x.notes) });
  function read(caseData) {
    const t = caseData && caseData.farmPrograms && typeof caseData.farmPrograms === "object" ? caseData.farmPrograms : {};
    return { office: str(t.office), officeContact: str(t.officeContact), farmNumber: str(t.farmNumber), programs: (Array.isArray(t.programs) ? t.programs : []).filter(x => x && x.id).map(readProg) };
  }
  const save = (caseData, t) => { caseData.farmPrograms = t; return t; };
  const check = f => {
    const bd = ["dueOn", "doneOn", "decisionOn", "on"].find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("agency" in f && !AGENCIES[f.agency]) return `agency is one of ${Object.keys(AGENCIES).join(", ")}.`;
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("status" in f && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    if ("appealDays" in f && str(f.appealDays) && !whole(f.appealDays, 365)) return "appealDays is a whole number of days from the decision letter.";
    return "";
  };
  const PROG_FIELDS = ["agency", "name", "number", "kind", "dueOn", "status", "fieldIds", "decisionOn", "appealDays", "notes"];
  const apply = (x, f) => { const o = { ...x }; for (const k of PROG_FIELDS) if (k in f) o[k] = f[k]; return readProg(o); };

  function set(caseData, f = {}) { const t = read(caseData); for (const k of ["office", "officeContact", "farmNumber"]) if (k in f) t[k] = str(f[k]); return { record: save(caseData, t) }; }
  function addProgram(caseData, f = {}) {
    if (!str(f.name)) return { error: "Name the program (for example: acreage report, EQIP contract)." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), program = apply({ id: seqOf(t.programs.map(x => x.id), "G"), practices: [], payments: [] }, f);
    t.programs.push(program); save(caseData, t); return { program };
  }
  function updateProgram(caseData, id, f = {}) {
    const t = read(caseData), i = t.programs.findIndex(x => x.id === id); if (i < 0) return { error: `No program ${id}.` };
    const bad = check(f); if (bad) return { error: bad };
    if ("name" in f && !str(f.name)) return { error: "The program needs a name." };
    t.programs[i] = apply(t.programs[i], f); save(caseData, t); return { program: t.programs[i] };
  }
  function addPractice(caseData, id, f = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return { error: `No program ${id}.` };
    if (!str(f.name)) return { error: "Name the practice (for example: cover crop, fencing, a waterer)." };
    const bad = check(f); if (bad) return { error: bad };
    const practice = readPr({ id: seqOf(t.programs.flatMap(y => y.practices.map(z => z.id)), "X"), name: f.name, dueOn: f.dueOn, doneOn: f.doneOn, payment: dollars(f.payment) });
    x.practices.push(practice); save(caseData, t); return { practice };
  }
  function updatePractice(caseData, pid, f = {}) {
    const t = read(caseData), x = t.programs.find(y => y.practices.some(z => z.id === pid)); if (!x) return { error: `No practice ${pid}.` };
    const bad = check(f); if (bad) return { error: bad };
    const i = x.practices.findIndex(z => z.id === pid), o = { ...x.practices[i] };
    for (const k of ["name", "dueOn", "doneOn"]) if (k in f) o[k] = f[k];
    if ("payment" in f) o.payment = dollars(f.payment);
    x.practices[i] = readPr(o); save(caseData, t); return { practice: x.practices[i] };
  }
  function addPayment(caseData, id, f = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return { error: `No program ${id}.` };
    const amount = dollars(f.amount); if (!amount) return { error: "Enter the amount received." };
    const bad = check(f); if (bad) return { error: bad };
    const payment = readPay({ id: seqOf(t.programs.flatMap(y => y.payments.map(z => z.id)), "Y"), on: f.on, amount, note: f.note });
    x.payments.push(payment); save(caseData, t); return { payment };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = JSON.stringify(t);
    t.programs = t.programs.filter(x => x.id !== id);
    for (const x of t.programs) { x.practices = x.practices.filter(z => z.id !== id); x.payments = x.payments.filter(z => z.id !== id); }
    if (JSON.stringify(t) === n) return { error: `Nothing called ${id}.` };
    save(caseData, t); return { removed: id };
  }

  const fieldsOf = caseData => { const F = farmLogs(); return F && caseData.farm ? F.state(caseData).fields : []; };
  /** What the office usually asks for, checked against the farm's own records */
  function checklist(caseData, id, { docs = 0 } = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return [];
    const fields = fieldsOf(caseData).filter(f => !x.fieldIds.length || x.fieldIds.includes(f.id)), E = equipment(), gear = E ? E.list(caseData) : [];
    const items = [
      { item: "Farm number on file", have: !!t.farmNumber },
      { item: "Fields with acres", have: fields.length > 0 && fields.every(f => f.acres), detail: fields.length ? `${fields.length} field${fields.length === 1 ? "" : "s"}` : "none yet" },
      { item: "Farm and tract numbers for each field", have: fields.length > 0 && fields.every(f => f.fsa), detail: fields.filter(f => !f.fsa).map(f => f.name).join(", ") },
      { item: "Application or contract number", have: !!x.number || x.status === "planning" }
    ];
    if (x.kind === "contract" || x.kind === "signup") items.push({ item: "Practices with due dates", have: x.practices.length > 0 && x.practices.every(z => z.dueOn) });
    if (x.kind === "loan") items.push({ item: "Equipment list", have: gear.length > 0, detail: gear.length ? `${gear.length} item${gear.length === 1 ? "" : "s"}` : "none yet" });
    items.push({ item: "Copies of forms, maps, receipts and letters", have: docs > 0, detail: docs ? `${docs} document${docs === 1 ? "" : "s"}` : "none yet" });
    return items;
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), soon = addDays(today, 30), out = { overdue: [], dueSoon: [], expected: {}, received: {}, appealBy: {} };
    for (const x of t.programs) {
      out.expected[x.id] = x.practices.reduce((s, z) => s + z.payment, 0);
      out.received[x.id] = x.payments.reduce((s, z) => s + z.amount, 0);
      const open = x.status !== "done" && x.status !== "denied";
      if (open && x.dueOn && (x.status === "planning")) (x.dueOn < today ? out.overdue : x.dueOn <= soon ? out.dueSoon : []).push(x.id);
      for (const z of x.practices) if (!z.doneOn && z.dueOn && open) (z.dueOn < today ? out.overdue : z.dueOn <= soon ? out.dueSoon : []).push(z.id);
      if (x.status === "denied" && x.decisionOn && x.appealDays) out.appealBy[x.id] = addDays(x.decisionOn, x.appealDays);
    }
    return out;
  }
  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], name = x => `${x.name}${x.number ? ` (${x.number})` : ""}`;
    if (t.programs.length && !t.office) out.push("Add your county office and its phone or email; every letter needs them.");
    for (const x of t.programs) {
      if (A.overdue.includes(x.id)) out.push(`${name(x)}: the ${x.kind === "report" ? "report" : "sign-up"} date ${x.dueOn} has passed. Call the office: ask whether a late filing is accepted and what it takes.`);
      else if (A.dueSoon.includes(x.id)) out.push(`${name(x)}: due ${x.dueOn}. Bring the checklist items to the office before then.`);
      for (const z of x.practices) {
        if (A.overdue.includes(z.id)) out.push(`${name(x)}: practice "${z.name}" was due ${z.dueOn} and isn't marked done. If you need more time, ask in writing before anything is cancelled.`);
        else if (A.dueSoon.includes(z.id)) out.push(`${name(x)}: practice "${z.name}" is due ${z.dueOn}. Keep receipts and photos of the finished work.`);
      }
      const done = x.practices.filter(z => z.doneOn && z.payment), owed = done.reduce((s, z) => s + z.payment, 0);
      if (owed && A.received[x.id] < owed) out.push(`${name(x)}: ${money(owed)} is expected for finished practices and ${money(A.received[x.id])} has been received. Ask the office when the rest will be paid.`);
      if (A.appealBy[x.id]) out.push(`${name(x)}: you entered ${x.appealDays} days from the decision letter to ask for reconsideration or appeal, until ${A.appealBy[x.id]}.`);
      else if (x.status === "denied" && !x.appealDays) out.push(`${name(x)}: the decision letter should say how and by when to ask for reconsideration or appeal. Enter the days it gives.`);
    }
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[farm, address, phone]`);
  const head = (t, x, today) => p(longDate(today)) + p(`To: ${esc(t.office) || "[county office]"}`) + p(`Re: ${esc(x.name)}${x.number ? `, ${esc(x.number)}` : ""}${t.farmNumber ? `; farm ${esc(t.farmNumber)}` : ""}`);
  function coverLetterHtml(caseData, id, { name = "", today = todayIso(), enclosed = [] } = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return "";
    const fields = fieldsOf(caseData).filter(f => x.fieldIds.includes(f.id));
    return head(t, x, today) + p(`Enclosed for ${esc(x.name)} (${esc(AGENCIES[x.agency])}) are the following:`)
      + `<ul>${(enclosed.length ? enclosed : ["[list each form and document]"]).map(e => `<li>${esc(e)}</li>`).join("")}</ul>`
      + (fields.length ? p(`Fields: ${fields.map(f => `${esc(f.name)}${f.acres ? ` (${f.acres} acres)` : ""}${f.fsa ? `, ${esc(f.fsa)}` : ""}`).join("; ")}.`) : "")
      + p("Please tell me if anything else is needed, and confirm the date you received this.") + sign(name);
  }
  function extensionHtml(caseData, id, { name = "", today = todayIso(), practice = "", reason = "" } = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return "";
    const z = x.practices.find(y => y.id === practice);
    return head(t, x, today) + p(`I am asking for more time to ${z ? `complete the practice "${esc(z.name)}", due ${longDate(z.dueOn) || "[date]"}` : `file ${esc(x.name)}, due ${longDate(x.dueOn) || "[date]"}`}.`)
      + p(esc(reason) || "[why: weather, a supplier delay, illness, equipment breakdown]") + p("I am asking for a new date of [date]. Please confirm in writing whether this is approved.") + sign(name);
  }
  function reconsiderationHtml(caseData, id, { name = "", today = todayIso(), reason = "" } = {}) {
    const t = read(caseData), x = t.programs.find(y => y.id === id); if (!x) return "";
    return head(t, x, today) + p(`I ask that you reconsider the decision${x.decisionOn ? ` dated ${longDate(x.decisionOn)}` : ""} on ${esc(x.name)}.`)
      + p(esc(reason) || "[what the decision got wrong, with the facts and documents that show it]")
      + p("Please also send me a copy of the documents the decision was based on, and tell me my further appeal rights.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], base = { type: "deadline", kind: "farm-programs", servedOn: "", method: "", count: 1, done: false };
    for (const x of t.programs) {
      if (x.status === "planning" && x.dueOn && x.dueOn >= today) out.push({ ...base, id: `fp-due-${x.id}`, title: `${x.name}: ${KINDS[x.kind].toLowerCase()} due`, due: x.dueOn, rule: "The date you entered from the office or program notice", steps: ["Go through the checklist in Farm programs."] });
      if (x.status !== "done" && x.status !== "denied") for (const z of x.practices) if (!z.doneOn && z.dueOn && z.dueOn >= today) out.push({ ...base, id: `fp-practice-${z.id}`, title: `${x.name}: ${z.name}`, due: z.dueOn, rule: "Practice due date from your contract", steps: ["Keep receipts and photos of the finished work."] });
      if (A.appealBy[x.id] && A.appealBy[x.id] >= today) out.push({ ...base, id: `fp-appeal-${x.id}`, title: `Reconsideration or appeal: ${x.name}`, due: A.appealBy[x.id], servedOn: x.decisionOn, rule: `${x.appealDays} days after the decision (as you entered from the letter)`, steps: ["Draft the reconsideration request in Farm programs."] });
    }
    return out;
  }

  return { AGENCIES, KINDS, STATUS, TAG, read, set, addProgram, updateProgram, addPractice, updatePractice, addPayment, remove, checklist, analysis, warnings, coverLetterHtml, extensionHtml, reconsiderationHtml, deadlineEntries, money };
});
