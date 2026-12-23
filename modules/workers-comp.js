// Workers' compensation claim (#822). A hurt worker has short deadlines: tell the employer (usually within 30 days),
// file the claim with the state agency, and dispute a denial or stopped checks. This keeps the injury, the notice to
// the employer, the claim, doctor visits and restrictions, missed work and checks, computes the deadlines from the
// state's starting points and drafts the written notice, a request for the claim file and a hearing request outline.
// Kept as:
//
//   caseData.workersComp = { state, injuredOn, how, bodyParts, employer, insurer, claimNumber, reportedOn, reportedTo,
//     reportedHow: written|verbal, claimFiledOn, deniedOn, weeklyWage (cents), backToWorkOn,
//     visits: [{ id, on, provider, authorized, restrictions, nextOn }], checks: [{ id, on, amount (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.WorkersComp) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WorkersComp = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, day] = d.split("-").map(Number); const t = new Date(Date.UTC(y + n, m - 1, day)); if (t.getUTCDate() !== day) t.setUTCDate(0); return t.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);
  const maxDate = (...ds) => ds.filter(Boolean).sort().pop() || "";

  // claimBy(t, lastMedical, lastCheck) gives the date to file the claim with the agency
  const STATES = {
    GA: { name: "Georgia", agency: "State Board of Workers' Compensation", form: "WC-14", noticeDays: 30, law: "O.C.G.A. §§ 34-9-80, 34-9-82", claimBy: (t, med, chk) => maxDate(addYears(t.injuredOn, 1), med && addYears(med, 1), chk && addYears(chk, 2)), claimRule: "1 year from the injury or the last authorized medical treatment paid by the employer, or 2 years from the last weekly check" },
    FL: { name: "Florida", agency: "Office of the Judges of Compensation Claims", form: "Petition for Benefits", noticeDays: 30, law: "Fla. Stat. §§ 440.185, 440.19", claimBy: (t, med, chk) => maxDate(addYears(t.injuredOn, 2), med && addYears(med, 1), chk && addYears(chk, 1)), claimRule: "2 years from the injury, or 1 year from the last payment of benefits or authorized treatment" },
    TX: { name: "Texas", agency: "Division of Workers' Compensation (TDI-DWC)", form: "DWC Form-041", noticeDays: 30, law: "Tex. Lab. Code §§ 409.001, 409.003", claimBy: t => addYears(t.injuredOn, 1), claimRule: "1 year from the injury" },
    CA: { name: "California", agency: "Division of Workers' Compensation", form: "DWC-1 claim form", noticeDays: 30, law: "Cal. Lab. Code §§ 5400, 5402, 5405", claimBy: t => addYears(t.injuredOn, 1), claimRule: "1 year from the injury (later for some injuries); the employer has 90 days after the claim form to deny or the injury is presumed covered", decisionDays: 90 },
    NC: { name: "North Carolina", agency: "Industrial Commission", form: "Form 18", noticeDays: 30, law: "N.C. Gen. Stat. §§ 97-22, 97-24", claimBy: t => addYears(t.injuredOn, 2), claimRule: "2 years from the injury" },
    US: { name: "Another state", agency: "the state workers' compensation agency", form: "the claim form", noticeDays: 30, law: "the state's workers' compensation law", claimBy: () => "", claimRule: "check the state's deadline" }
  };
  const TEXT = ["how", "bodyParts", "employer", "insurer", "claimNumber", "reportedTo"];
  const DATES = ["injuredOn", "reportedOn", "claimFiledOn", "deniedOn", "backToWorkOn"];

  function read(caseData) {
    const t = caseData && caseData.workersComp && typeof caseData.workersComp === "object" ? caseData.workersComp : {};
    const out = { state: STATES[t.state] ? t.state : "", reportedHow: t.reportedHow === "written" ? "written" : t.reportedHow === "verbal" ? "verbal" : "", weeklyWage: Number(t.weeklyWage) || 0, visits: arr(t.visits), checks: arr(t.checks) };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  function store(caseData) {
    if (!caseData.workersComp || typeof caseData.workersComp !== "object") caseData.workersComp = {};
    const t = caseData.workersComp; t.visits = arr(t.visits); t.checks = arr(t.checks);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.reportedHow && !["written", "verbal"].includes(f.reportedHow)) return { error: "Reported how: written or verbal." };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    let wage;
    if (f.weeklyWage !== undefined) { wage = cents(f.weeklyWage); if (Number.isNaN(wage)) return { error: "Weekly wage should be a number." }; }
    const t = store(caseData);
    for (const k of TEXT.concat(DATES, ["state", "reportedHow"])) if (f[k] !== undefined) t[k] = str(f[k]);
    if (wage !== undefined) t.weeklyWage = wage;
    return { claim: read(caseData) };
  }
  function addVisit(caseData, f = {}) {
    if (!ISO.test(str(f.on))) return { error: "Visit date should be YYYY-MM-DD." };
    if (f.nextOn && !ISO.test(str(f.nextOn))) return { error: "Next appointment should be YYYY-MM-DD." };
    const t = store(caseData), v = { id: nextId(t.visits, "V"), on: str(f.on), provider: str(f.provider), authorized: !(f.authorized === false || f.authorized === "false"), restrictions: str(f.restrictions), nextOn: str(f.nextOn) };
    t.visits.push(v); t.visits.sort((a, b) => a.on.localeCompare(b.on));
    return { visit: v };
  }
  function addCheck(caseData, f = {}) {
    if (!ISO.test(str(f.on))) return { error: "Check date should be YYYY-MM-DD." };
    const amount = cents(f.amount);
    if (Number.isNaN(amount)) return { error: "Amount should be a number." };
    const t = store(caseData), c = { id: nextId(t.checks, "K"), on: str(f.on), amount };
    t.checks.push(c); t.checks.sort((a, b) => a.on.localeCompare(b.on));
    return { check: c };
  }
  function remove(caseData, list, id) {
    const t = store(caseData);
    if (!["visits", "checks"].includes(list)) return false;
    const before = t[list].length; t[list] = t[list].filter(x => x.id !== id);
    return t[list].length !== before;
  }

  function dates(caseData) {
    const t = read(caseData), s = STATES[t.state];
    if (!s || !t.injuredOn) return { noticeBy: "", claimBy: "", decisionBy: "", lastMedical: "", lastCheck: "" };
    const lastMedical = t.visits.filter(v => v.authorized).map(v => v.on).pop() || "", lastCheck = (t.checks[t.checks.length - 1] || {}).on || "";
    return { noticeBy: addDays(t.injuredOn, s.noticeDays), claimBy: s.claimBy(t, lastMedical, lastCheck), decisionBy: s.decisionDays && t.claimFiledOn ? addDays(t.claimFiledOn, s.decisionDays) : "", lastMedical, lastCheck };
  }
  function totals(caseData) {
    const t = read(caseData);
    return { paid: t.checks.reduce((n, c) => n + c.amount, 0), estimateWeekly: t.weeklyWage ? Math.round((t.weeklyWage * 2) / 3) : 0 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], d = dates(caseData), out = [];
    if (!t.state) out.push("Pick the state where you work.");
    if (!t.injuredOn) out.push("Enter the date of the injury (or when you learned a condition was work-related).");
    if (s && t.injuredOn) {
      if (!t.reportedOn) out.push(d.noticeBy >= today ? `Tell your employer in writing by ${longDate(d.noticeBy)} (${s.noticeDays} days).` : `The ${s.noticeDays}-day notice date (${longDate(d.noticeBy)}) has passed. Give written notice now and note any reason for the delay.`);
      else if (t.reportedOn > d.noticeBy) out.push(`Notice was given ${t.reportedOn}, after ${d.noticeBy}; note why it was late.`);
      if (t.reportedOn && t.reportedHow !== "written") out.push("Follow up a verbal report with a short written notice, and keep a copy.");
      if (!t.claimFiledOn && d.claimBy) out.push(d.claimBy >= today ? `File the claim (${s.form}) with the ${s.agency} by ${longDate(d.claimBy)}; reporting to the employer isn't the same as filing.` : `The claim date ${longDate(d.claimBy)} may have passed (${s.claimRule}); ask the ${s.agency}.`);
      if (d.decisionBy) out.push(t.deniedOn ? "" : `If the employer hasn't denied the claim by ${longDate(d.decisionBy)}, it is presumed covered.`);
    }
    if (t.deniedOn && s) out.push(`Denied ${t.deniedOn}: you can ask the ${s.agency} for a hearing. Ask the insurer for the claim file and the reason in writing.`);
    if (d.lastCheck && !t.backToWorkOn && addDays(d.lastCheck, 14) < today) out.push(`No check logged since ${d.lastCheck}. If checks stopped, ask the insurer why in writing; some states require notice before stopping.`);
    const missed = t.visits.filter(v => v.nextOn && v.nextOn < today && !t.visits.some(x => x.on >= v.nextOn));
    if (missed.length) out.push(`The appointment on ${missed[missed.length - 1].nextOn} has no visit logged. Missing authorized treatment can be used to stop benefits.`);
    if (t.visits.some(v => !v.authorized)) out.push("Some visits were with a doctor the insurer didn't authorize; those bills may not be covered. Ask for the panel or network list.");
    if (t.weeklyWage) out.push(`Weekly checks are typically about two-thirds of the average weekly wage (about ${money(totals(caseData).estimateWeekly)}), up to a state maximum.`);
    if (s) out.push(`To check: ${s.law}. Claim deadline: ${s.claimRule}.`);
    return out.filter(Boolean);
  }

  function noticeHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.employer || "[Employer]")}<br>Attn: ${esc(t.reportedTo || "[Supervisor or HR]")}</p>
<p><strong>Re: Written notice of work injury</strong></p>
<p>I was injured at work on ${esc(longDate(t.injuredOn) || "[date]")}${t.how ? `: ${esc(t.how)}` : ""}.${t.bodyParts ? ` I hurt my ${esc(t.bodyParts)}.` : ""}${t.reportedOn && t.reportedOn !== date ? ` I first reported it on ${esc(longDate(t.reportedOn))}.` : ""}</p>
<p>Please report this to your workers' compensation insurer, send me the list of authorized doctors, and give me the claim number.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Phone]</p>`;
  }
  function fileRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.insurer || "[Insurance company or adjuster]")}</p>
<p><strong>Re: Claim ${esc(t.claimNumber || "[number]")}, injury of ${esc(longDate(t.injuredOn) || "[date]")}, employer ${esc(t.employer || "[employer]")}</strong></p>
<p>Please send me a copy of my claim file, including the first report of injury, medical records and reports you received, wage statement, payment history${t.deniedOn ? ", and the written reason the claim was denied" : ""}.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}</p>`;
  }
  function hearingOutlineHtml(caseData) {
    const t = read(caseData), s = STATES[t.state] || STATES.US, d = dates(caseData), tt = totals(caseData);
    return `<h2>Outline: request for a hearing on a workers' compensation claim</h2>
<p><em>File the ${esc(s.agency)}'s own form (${esc(s.form)} or its hearing request form). This outline is for organizing the facts.</em></p>
<ol>
<li><strong>Injury:</strong> ${esc(longDate(t.injuredOn) || "[date]")}${t.how ? `, ${esc(t.how)}` : ""}${t.bodyParts ? `; ${esc(t.bodyParts)}` : ""}. Employer ${esc(t.employer || "[employer]")}; insurer ${esc(t.insurer || "[insurer]")}; claim ${esc(t.claimNumber || "[number]")}.</li>
<li><strong>Notice:</strong> ${t.reportedOn ? `${esc(t.reportedHow || "reported")} notice to ${esc(t.reportedTo || "the employer")} on ${esc(longDate(t.reportedOn))}` : "[when and how you told the employer]"}.</li>
<li><strong>Treatment:</strong> ${t.visits.length ? `${t.visits.length} visit${t.visits.length === 1 ? "" : "s"}, last ${esc(longDate(d.lastMedical || t.visits[t.visits.length - 1].on))}` : "[doctors and dates]"}${t.visits.filter(v => v.restrictions).length ? `; restrictions: ${esc(t.visits.filter(v => v.restrictions).pop().restrictions)}` : ""}.</li>
<li><strong>Benefits:</strong> ${tt.paid ? `${esc(money(tt.paid))} paid, last check ${esc(longDate(d.lastCheck))}` : "none paid"}${t.deniedOn ? `; denied ${esc(longDate(t.deniedOn))}` : ""}.</li>
<li><strong>Issues:</strong> [compensability, weekly benefits, medical treatment, change of doctor, penalties].</li>
<li><strong>Request:</strong> a hearing and an order for the benefits owed.</li>
</ol>
<p><em>${esc(s.law)}. Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), s = STATES[t.state], out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "workers-comp", title, due, rule, steps: [], servedOn: t.injuredOn, method: "", count: 1, done: false }); };
    if (!s) return out;
    if (!t.reportedOn) push("wc-notice", "Written notice of injury to the employer", d.noticeBy, `${s.law}: ${s.noticeDays} days`);
    if (!t.claimFiledOn) push("wc-claim", `File the workers' comp claim (${s.form})`, d.claimBy, s.claimRule);
    if (!t.deniedOn) push("wc-decision", "Employer's 90 days to deny the claim ends", d.decisionBy, s.claimRule);
    return out;
  }

  return { STATES, read, set, addVisit, addCheck, remove, dates, totals, warnings, noticeHtml, fileRequestHtml, hearingOutlineHtml, deadlineEntries, money };
});
