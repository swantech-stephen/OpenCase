// Medical leave denied, or fired for taking leave (#921). The Family and Medical Leave Act gives eligible workers up to
// 12 weeks of job-protected leave a year (26 to care for a servicemember) for their own serious health condition, a
// family member's, or a new child; the Pregnant Workers Fairness Act requires reasonable accommodation for pregnancy
// at employers with 15 or more workers. This checks FMLA eligibility (29 U.S.C. § 2611: 50 employees within 75 miles,
// 12 months, 1,250 hours), keeps a log of leave taken against the yearly limit, tracks the employer's notice
// (5 business days, 29 C.F.R. § 825.300) and the certification due date (15 calendar days, § 825.305), and the time
// limits to act: an FMLA suit within 2 years, 3 if willful (29 U.S.C. § 2617(c)); an EEOC charge for a PWFA denial
// within 180 days, 300 in most states. Kept as:
//
//   caseData.medicalLeave = { employer, state, reason, employees, nearby, hiredOn, hours, requestedOn, noticeOn,
//     certAskedOn, certSentOn, deniedOn, firedOn, notes, leave: [{ id, from, to, days, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.MedicalLeave) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MedicalLeave = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  const addBusinessDays = (d, n) => { let t = ms(d), k = 0; while (k < n) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) k++; } return iso(t); };
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd)); if (x.getUTCMonth() !== m - 1) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const addMonths = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, dd)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0; };
  const id = () => Math.random().toString(36).slice(2, 10);

  const REASONS = {
    own: "My own serious health condition",
    family: "Caring for a spouse, child or parent with a serious health condition",
    baby: "A new child (birth, adoption or foster care)",
    military: "Caring for a servicemember with a serious injury or illness",
    exigency: "A family member's military deployment",
    pregnancy: "Pregnancy accommodation (not leave, or leave too)"
  };
  const DATES = ["hiredOn", "requestedOn", "noticeOn", "certAskedOn", "certSentOn", "deniedOn", "firedOn"];
  const TEXT = ["employer", "notes"];
  const limitWeeks = reason => (reason === "military" ? 26 : 12);

  function read(caseData) {
    const t = caseData && caseData.medicalLeave && typeof caseData.medicalLeave === "object" ? caseData.medicalLeave : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), reason: REASONS[t.reason] ? t.reason : "own", employees: num(t.employees), nearby: t.nearby === true || t.nearby === "true", hours: num(t.hours),
      leave: (Array.isArray(t.leave) ? t.leave : []).filter(x => x && ISO.test(str(x.from)) && ISO.test(str(x.to))).map(x => ({ id: str(x.id), from: str(x.from), to: str(x.to), days: num(x.days), note: str(x.note) })).sort((a, b) => a.from.localeCompare(b.from)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.medicalLeave = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("reason" in f && str(f.reason) && !REASONS[str(f.reason)]) return { error: `reason is one of ${Object.keys(REASONS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("reason" in f && str(f.reason)) t.reason = str(f.reason);
    ["employees", "hours"].forEach(k => { if (k in f) t[k] = num(f[k]); });
    if ("nearby" in f) t.nearby = f.nearby === true || f.nearby === "true";
    return { record: save(caseData, t) };
  }
  /** Leave taken: { from, to, days (work days off; counted from the dates if left out), note } */
  function addLeave(caseData, f = {}) {
    if (!ISO.test(str(f.from)) || !ISO.test(str(f.to))) return { error: "Give the first and last day off as YYYY-MM-DD." };
    if (str(f.to) < str(f.from)) return { error: "The leave ends before it starts." };
    let days = num(f.days);
    if (!days) { for (let t = ms(str(f.from)); t <= ms(str(f.to)); t += 86400000) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) days++; } }
    const t = read(caseData), x = { id: id(), from: str(f.from), to: str(f.to), days, note: str(f.note) };
    t.leave.push(x); save(caseData, t);
    return { leave: x };
  }
  function removeLeave(caseData, rid) {
    const t = read(caseData), n = t.leave.length;
    t.leave = t.leave.filter(x => x.id !== rid);
    if (t.leave.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** FMLA eligibility; each check is true, false or null (not known yet) */
  function eligibility(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), asOf = t.requestedOn || today;
    const checks = [
      { key: "employees", label: "Employer has 50 or more employees", ok: t.employees ? t.employees >= 50 : null },
      { key: "nearby", label: "50 or more of them work within 75 miles of my worksite", ok: t.employees && t.employees < 50 ? false : t.nearby ? true : null },
      { key: "months", label: "Worked there at least 12 months (they need not be in a row)", ok: t.hiredOn ? addMonths(t.hiredOn, 12) <= asOf : null },
      { key: "hours", label: "Worked at least 1,250 hours in the 12 months before leave", ok: t.hours ? t.hours >= 1250 : null }
    ];
    const eligible = checks.some(c => c.ok === false) ? false : checks.every(c => c.ok === true) ? true : null;
    return { checks, eligible };
  }
  function used(caseData) {
    const t = read(caseData), days = t.leave.reduce((s, x) => s + x.days, 0), limit = limitWeeks(t.reason);
    return { days, weeks: Math.round(days / 5 * 10) / 10, limitWeeks: limit, leftWeeks: Math.max(0, Math.round((limit - days / 5) * 10) / 10) };
  }
  function dates(caseData) {
    const t = read(caseData), trigger = t.firedOn || t.deniedOn;
    return {
      noticeBy: t.requestedOn ? addBusinessDays(t.requestedOn, 5) : "",
      certDueBy: t.certAskedOn ? addDays(t.certAskedOn, 15) : "",
      suitBy: trigger ? addYears(trigger, 2) : "", suitWillfulBy: trigger ? addYears(trigger, 3) : "",
      eeocBy: t.reason === "pregnancy" && trigger ? addDays(trigger, 180) : "", eeoc300By: t.reason === "pregnancy" && trigger ? addDays(trigger, 300) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), E = eligibility(caseData, { today }), U = used(caseData), d = dates(caseData), out = [];
    if (t.reason === "pregnancy") out.push("Pregnancy accommodations fall under the Pregnant Workers Fairness Act: employers with 15 or more workers, with no 12-month or hours requirement. Ask in writing and keep the answer.");
    else if (E.eligible === true) out.push("From what you entered, you meet the FMLA's eligibility rules.");
    else if (E.eligible === false) out.push(`From what you entered, the FMLA may not cover you (${E.checks.filter(c => c.ok === false).map(c => c.label.toLowerCase()).join("; ")}). Many states have their own leave laws that cover smaller employers or newer workers; check yours.`);
    else out.push("Fill in the employer size, your start date and hours to check FMLA eligibility.");
    if (U.days) out.push(`Leave logged: ${U.days} work day${U.days === 1 ? "" : "s"} (about ${U.weeks} week${U.weeks === 1 ? "" : "s"}) of ${U.limitWeeks}; about ${U.leftWeeks} left this leave year.`);
    if (d.noticeBy) {
      if (t.noticeOn && t.noticeOn > d.noticeBy) out.push(`The employer's eligibility notice came ${t.noticeOn}, after the 5 business days the rules give (${d.noticeBy}).`);
      else if (!t.noticeOn && today > d.noticeBy) out.push(`No eligibility notice recorded, and the 5 business days ran out ${d.noticeBy}. Ask for it in writing.`);
    }
    if (d.certDueBy && !t.certSentOn) out.push(today > d.certDueBy ? `The medical certification was due back ${d.certDueBy} and isn't marked sent. If it's late, send it now with a note on why (the rules allow more time when you've tried in good faith).` : `The medical certification is due back by ${d.certDueBy} (15 calendar days after they asked). If the provider is slow, tell the employer in writing that you're trying.`);
    if (t.firedOn) {
      const near = t.leave.some(x => x.from <= t.firedOn && addDays(x.to, 60) >= t.firedOn) || (t.requestedOn && t.requestedOn <= t.firedOn && addDays(t.requestedOn, 90) >= t.firedOn);
      if (near) out.push("You were let go during or soon after asking for or taking leave. Timing like that is something agencies and courts look at for interference or retaliation; write down who said what and when.");
    }
    if (d.suitBy) out.push(`An FMLA claim must be filed within 2 years (3 if willful): by ${d.suitBy} (${d.suitWillfulBy} if willful). The Department of Labor's Wage and Hour Division also takes complaints.`);
    if (d.eeocBy) out.push(`For a pregnancy accommodation denial, an EEOC charge is due within 180 days (${d.eeocBy}), or 300 days in states with their own agency (${d.eeoc300By}).`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function requestHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), first = t.leave[0];
    return p(`To: ${esc(t.employer) || "[employer]"}, Human Resources`)
      + p(`Re: Request for ${t.reason === "pregnancy" ? "a pregnancy accommodation" : "leave under the Family and Medical Leave Act"}`)
      + p(`I am writing to request ${t.reason === "pregnancy" ? "a reasonable accommodation under the Pregnant Workers Fairness Act" : "leave under the Family and Medical Leave Act"}. The reason: ${esc(REASONS[t.reason].toLowerCase())}.`)
      + p(first ? `I expect to need leave starting ${longDate(first.from)}${first.to ? ` through ${longDate(first.to)}` : ""}.` : "I expect to need leave starting [date] for about [how long].")
      + p(t.reason === "pregnancy" ? "The accommodation I am asking for: [describe it, for example more breaks, a stool, no heavy lifting, schedule change, time off for appointments]." : "Please send me the eligibility and rights notice and let me know if you need a medical certification, and the date it is due.")
      + p("Please answer in writing. Thank you.") + p(`${esc(name) || "[your name]"}`);
  }
  function certHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), d = dates(caseData);
    return p(`To: ${esc(t.employer) || "[employer]"}, Human Resources`) + p("Re: Medical certification for my leave request")
      + p(`You asked for a medical certification${t.certAskedOn ? ` on ${longDate(t.certAskedOn)}` : ""}${d.certDueBy ? `, due ${longDate(d.certDueBy)}` : ""}. ${t.certSentOn ? `I am sending it with this letter.` : "Enclosed is the completed certification from my health care provider."}`)
      + p("If anything in it is unclear or incomplete, please tell me in writing what is missing, and give me the 7 days the rules allow to fix it.")
      + p(`${esc(name) || "[your name]"}`);
  }
  function whdHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), E = eligibility(caseData, { today }), U = used(caseData);
    return p("<strong>Summary for a complaint to the US Department of Labor, Wage and Hour Division</strong>")
      + `<ul><li>Worker: ${esc(name) || "[your name]"}</li><li>Employer: ${esc(t.employer) || "[employer]"}${t.state ? ` (${esc(t.state)})` : ""}</li><li>About ${t.employees || "[number]"} employees</li><li>Started work: ${t.hiredOn ? longDate(t.hiredOn) : "[date]"}; hours in the last 12 months: ${t.hours || "[hours]"}</li><li>Reason for leave: ${esc(REASONS[t.reason])}</li></ul>`
      + p("Eligibility:") + `<ul>${E.checks.map(c => `<li>${esc(c.label)}: ${c.ok === true ? "yes" : c.ok === false ? "no" : "[unknown]"}</li>`).join("")}</ul>`
      + p("What happened:") + `<ul>${[t.requestedOn && `Asked for leave ${longDate(t.requestedOn)}`, t.noticeOn && `Employer's notice ${longDate(t.noticeOn)}`, t.certAskedOn && `Certification asked for ${longDate(t.certAskedOn)}`, t.certSentOn && `Certification sent ${longDate(t.certSentOn)}`, t.deniedOn && `Leave denied ${longDate(t.deniedOn)}`, t.firedOn && `Let go ${longDate(t.firedOn)}`].filter(Boolean).map(x => `<li>${x}</li>`).join("") || "<li>[Dates]</li>"}</ul>`
      + (t.leave.length ? p(`Leave taken (${U.days} work days):`) + `<ul>${t.leave.map(x => `<li>${longDate(x.from)} – ${longDate(x.to)}, ${x.days} days${x.note ? `: ${esc(x.note)}` : ""}</li>`).join("")}</ul>` : "")
      + p("I ask the Division to investigate whether my FMLA rights were interfered with or whether I was retaliated against.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.medicalLeave) return [];
    const t = read(caseData), d = dates(caseData), out = [], who = t.employer ? `: ${t.employer}` : "";
    const base = { kind: "medical-leave", servedOn: "", method: "", count: 1, done: false };
    if (d.certDueBy && !t.certSentOn && d.certDueBy >= today) out.push({ ...base, id: "fml-cert", type: "response", title: `Medical certification due to the employer${who}`, due: d.certDueBy, rule: "15 calendar days after the employer asks (29 C.F.R. § 825.305)", steps: ["Get the form to your provider, and send it back with a cover letter."] });
    if (d.suitBy && d.suitBy >= today) out.push({ ...base, id: "fml-suit", type: "filing", title: `Last day to file an FMLA claim${who}`, due: d.suitBy, rule: "2 years, 3 if willful (29 U.S.C. § 2617(c))", steps: ["File with the court, or a complaint with the Department of Labor, before this date."] });
    if (d.eeocBy && d.eeocBy >= today) out.push({ ...base, id: "fml-eeoc", type: "filing", title: `EEOC charge for the pregnancy accommodation denial${who}`, due: d.eeocBy, rule: "180 days (300 where a state agency covers it), 42 U.S.C. § 2000gg-2", steps: ["File the charge with the EEOC or your state's agency."] });
    return out;
  }

  return { REASONS, read, set, addLeave, removeLeave, eligibility, used, dates, warnings, requestHtml, certHtml, whdHtml, deadlineEntries };
});
