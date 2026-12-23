// Workplace safety complaint (OSHA) and retaliation (#1040): workers can report unsafe conditions to OSHA or a state
// plan, ask that their name be kept confidential and are protected from retaliation, but a Section 11(c) retaliation
// complaint is due within 30 days of the adverse action. Keeps the employer and worksite, whether a state plan
// covers it, hazards H1.. (what, where, since when, injuries, fixed), the report to the employer and to OSHA (dates,
// case number, inspection), imminent danger, confidentiality, an adverse action after the report with its date, the
// retaliation complaint, and documents (exhibits). Flags the 30-day deadline, hazards still open a week after the
// employer was told, imminent danger and an adverse action soon after a report. Drafts an OSHA safety complaint, an
// 11(c) retaliation complaint worksheet and a hazard letter to the employer.
//
//   caseData.workplaceSafety = { employer, worksite, statePlan, toldEmployerOn, oshaFiledOn, oshaCase, inspectionOn,
//     imminent, confidential, adverse, adverseOn, retaliationFiledOn, hazards: [{ id, what, where, since, injuries, fixed }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.WorkplaceSafety) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WorkplaceSafety = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";

  const TAG = "workplace-safety";
  const RETALIATION_DAYS = 30;
  const NEAR = 10;
  const OPEN_DAYS = 7;
  const DATES = ["toldEmployerOn", "oshaFiledOn", "inspectionOn", "adverseOn", "retaliationFiledOn"];

  function read(caseData) {
    const w = caseData && caseData.workplaceSafety && typeof caseData.workplaceSafety === "object" ? caseData.workplaceSafety : {};
    const o = { employer: str(w.employer), worksite: str(w.worksite), oshaCase: str(w.oshaCase), adverse: str(w.adverse),
      statePlan: w.statePlan === true, imminent: w.imminent === true, confidential: w.confidential === true,
      hazards: (Array.isArray(w.hazards) ? w.hazards : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), where: str(x.where), since: date(x.since), injuries: str(x.injuries), fixed: x.fixed === true })),
      docs: uids(w.docs) };
    for (const k of DATES) o[k] = date(w[k]);
    return o;
  }
  const save = (caseData, w) => { caseData.workplaceSafety = w; return w; };

  function set(caseData, f = {}) {
    const w = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["employer", "worksite", "oshaCase", "adverse", ...DATES]) if (k in f) w[k] = str(f[k]);
    for (const k of ["statePlan", "imminent", "confidential"]) if (k in f) w[k] = yes(f[k]);
    return { record: save(caseData, w) };
  }
  function addHazard(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the hazard is." };
    if (str(f.since) && !ISO.test(str(f.since))) return { error: "since should be YYYY-MM-DD." };
    const w = read(caseData), x = { id: `H${w.hazards.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, what: str(f.what), where: str(f.where), since: str(f.since), injuries: str(f.injuries), fixed: yes(f.fixed) };
    w.hazards.push(x); save(caseData, w); return { item: x };
  }
  function updateHazard(caseData, id, f = {}) {
    const w = read(caseData), x = w.hazards.find(y => y.id === id);
    if (!x) return { error: `No hazard ${id}.` };
    if ("since" in f && str(f.since) && !ISO.test(str(f.since))) return { error: "since should be YYYY-MM-DD." };
    for (const k of ["what", "where", "since", "injuries"]) if (k in f) x[k] = str(f[k]);
    if ("fixed" in f) x.fixed = yes(f.fixed);
    save(caseData, w); return { item: x };
  }
  function removeHazard(caseData, id) {
    const w = read(caseData), n = w.hazards.length;
    w.hazards = w.hazards.filter(y => y.id !== id);
    if (w.hazards.length === n) return { error: `No hazard ${id}.` };
    save(caseData, w); return { ok: true };
  }
  function attachDocs(caseData, list) { const w = read(caseData); w.docs = uids([...w.docs, ...(list || [])]); save(caseData, w); return w.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const w = read(caseData), open = w.hazards.filter(x => !x.fixed);
    const retaliationBy = w.adverseOn && !w.retaliationFiledOn ? addDays(w.adverseOn, RETALIATION_DAYS) : "";
    const left = retaliationBy ? days(today, retaliationBy) : null;
    const firstReport = [w.toldEmployerOn, w.oshaFiledOn].filter(Boolean).sort()[0] || "";
    return { open: open.length, retaliationBy, retaliationLeft: left, retaliationNear: left != null && left >= 0 && left <= NEAR, retaliationPassed: left != null && left < 0,
      unfixed: !!w.toldEmployerOn && open.length > 0 && days(w.toldEmployerOn, today) >= OPEN_DAYS, injuries: w.hazards.some(x => x.injuries),
      soonAfter: !!firstReport && !!w.adverseOn && days(firstReport, w.adverseOn) >= 0 && days(firstReport, w.adverseOn) <= 90 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const w = read(caseData), A = analysis(caseData, { today }), out = [];
    if (w.imminent) out.push("If anyone could be killed or seriously hurt right now, call OSHA at 1-800-321-6742 (or 911) instead of waiting on a written complaint. You may refuse dangerous work in some situations; ask OSHA.");
    if (!w.employer || !w.hazards.length) out.push("Enter the employer and each hazard: what it is, where, since when, and any injuries.");
    if (A.unfixed) out.push(`You told the employer on ${longDate(w.toldEmployerOn)} and ${A.open} hazard${A.open === 1 ? " is" : "s are"} still not fixed. You can file a complaint with OSHA${w.statePlan ? " or the state plan" : ""}; photos with dates help.`);
    if (A.retaliationNear) out.push(`A retaliation complaint for the ${w.adverse || "adverse action"} on ${longDate(w.adverseOn)} is due to OSHA by ${longDate(A.retaliationBy)} (${A.retaliationLeft} day${A.retaliationLeft === 1 ? "" : "s"} left). It can be filed by phone, online or in person.`);
    else if (A.retaliationPassed) out.push(`The 30 days to file an 11(c) retaliation complaint for the action on ${longDate(w.adverseOn)} ran on ${longDate(A.retaliationBy)}. Other laws or a state plan may give more time; see Whistleblower retaliation.`);
    if (A.soonAfter) out.push("The adverse action came soon after the safety report. Timing like that is often part of a retaliation case; keep the dates and anything said about the report.");
    if (!w.confidential && w.hazards.length) out.push("You can ask OSHA not to tell the employer your name when you file.");
    if (w.statePlan) out.push("A state plan may have its own complaint process and deadlines in addition to federal OSHA.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone]")}`);
  const hazardList = w => `<ul>${(w.hazards.length ? w.hazards : [{ what: "[hazard]" }]).map(x => `<li>${esc(x.what)}${x.where ? `, at ${esc(x.where)}` : ""}${x.since ? `, since ${longDate(x.since)}` : ""}${x.injuries ? `; injuries: ${esc(x.injuries)}` : ""}${x.fixed ? " (since fixed)" : ""}</li>`).join("")}</ul>`;

  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const w = read(caseData);
    return p(longDate(today)) + p(`To: ${w.statePlan ? "State occupational safety and health plan / " : ""}Occupational Safety and Health Administration`)
      + p(`Re: Safety and health complaint, ${esc(w.employer) || "[employer]"}${w.worksite ? `, ${esc(w.worksite)}` : ""}`)
      + p("I am an employee at this worksite and report these hazards:") + hazardList(w)
      + p(w.toldEmployerOn ? `I told the employer on ${longDate(w.toldEmployerOn)}; the hazards marked above as open have not been fixed.` : "[Whether and when the employer was told.]")
      + (w.imminent ? p("I believe these conditions present an imminent danger of death or serious harm.") : "")
      + p(w.confidential ? "Please do not reveal my name to the employer." : "[Say whether you want your name kept from the employer.]")
      + p("I ask for an inspection.") + sign(name);
  }
  function retaliationHtml(caseData, { name = "", today = todayIso() } = {}) {
    const w = read(caseData), A = analysis(caseData, { today });
    return p(`Retaliation complaint worksheet (OSHA Section 11(c)), prepared ${longDate(today)}`)
      + p(`Employer: ${esc(w.employer) || "[employer]"}${w.worksite ? `, ${esc(w.worksite)}` : ""}`)
      + p(`Protected activity: I reported safety or health hazards${w.toldEmployerOn ? ` to the employer on ${longDate(w.toldEmployerOn)}` : ""}${w.oshaFiledOn ? `${w.toldEmployerOn ? " and" : ""} to OSHA on ${longDate(w.oshaFiledOn)}${w.oshaCase ? ` (case ${esc(w.oshaCase)})` : ""}` : ""}.`) + hazardList(w)
      + p(`Adverse action: ${esc(w.adverse) || "[what happened]"}${w.adverseOn ? ` on ${longDate(w.adverseOn)}` : ""}.`)
      + (A.retaliationBy ? p(`File by: ${longDate(A.retaliationBy)} (30 days from the adverse action).`) : "")
      + p("Why I believe it was because of the report: [timing, what was said, who knew, how others were treated].")
      + p("Witnesses: [names and how to reach them].") + p("What I ask for: [reinstatement, back pay, removal of discipline].") + sign(name);
  }
  function employerHtml(caseData, { name = "", today = todayIso() } = {}) {
    const w = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(w.employer) || "[employer]"}`) + p(`Re: Safety hazards${w.worksite ? ` at ${esc(w.worksite)}` : ""}`)
      + p("I am writing to report these hazards and ask that they be fixed:") + hazardList(w)
      + p("Please tell me in writing what will be done and when. I am making this report in good faith for the safety of everyone at work.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const w = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.retaliationBy) out.push({ id: "osh-11c", type: "deadline", kind: "workplace-safety", title: "OSHA retaliation complaint due", due: A.retaliationBy,
      rule: "30 days from the adverse action (29 U.S.C. § 660(c))", steps: ["File with OSHA by phone, online or in person.", "Keep the confirmation."], servedOn: w.adverseOn, method: "", count: 1, done: false });
    return out;
  }

  return { TAG, RETALIATION_DAYS, read, set, addHazard, updateHazard, removeHazard, attachDocs, analysis, warnings, complaintHtml, retaliationHtml, employerHtml, deadlineEntries };
});
