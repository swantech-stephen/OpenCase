// Prison grievances (#890). A person in jail or prison, or family helping, with a complaint about conditions, medical
// care, use of force or retaliation. Federal law (42 U.S.C. § 1997e(a)) and most states require using every level of
// the facility's grievance process, on time, before a lawsuit about prison conditions; missing a step usually ends the
// case. Keeps the facility's process (levels and time limits), each grievance and its levels, sick-call requests and
// witnesses, works out the next deadline and whether a grievance looks exhausted, and drafts a grievance or appeal, a
// request for the grievance records and an exhaustion timeline. Kept as:
//
//   caseData.prisonGrievance = { facility, idNumber, system: ""|bop|state|jail, levels: [{ name, fileDays, answerDays }],
//     notes,
//     grievances: [{ id, issue, incidentOn, people, steps: [{ level (0-based), filedOn, number, answeredOn,
//       result: ""|granted|partial|denied|rejected }] }],
//     sickCalls: [{ id, on, request, answer }],
//     witnesses: [{ id, name, number, saw }] }
//
// Pure logic with no DOM code, shared by the browser (window.PrisonGrievance) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PrisonGrievance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const days = (v, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n <= 365 ? n : d; };

  // Federal Bureau of Prisons Administrative Remedy Program (28 C.F.R. §§ 542.13-542.18). fileDays: days to file this
  // level (from the incident for the first, from the answer below for the rest); answerDays: days the facility has to
  // answer. Other systems: copy the time limits from the facility's grievance policy or handbook.
  const SYSTEMS = {
    bop: { label: "Federal Bureau of Prisons", cite: "28 C.F.R. §§ 542.14, 542.15, 542.18", levels: [
      { name: "BP-9 to the Warden (after informal resolution, BP-8)", fileDays: 20, answerDays: 20 },
      { name: "BP-10 to the Regional Director", fileDays: 20, answerDays: 30 },
      { name: "BP-11 to the General Counsel (Central Office)", fileDays: 30, answerDays: 40 }] },
    state: { label: "State prison", cite: "the department of corrections grievance policy", levels: [
      { name: "Grievance", fileDays: 15, answerDays: 30 }, { name: "Appeal", fileDays: 15, answerDays: 30 }] },
    jail: { label: "County or city jail", cite: "the jail's inmate handbook", levels: [
      { name: "Grievance", fileDays: 7, answerDays: 15 }, { name: "Appeal", fileDays: 5, answerDays: 15 }] }
  };
  const RESULT = { granted: "Granted", partial: "Partly granted", denied: "Denied", rejected: "Rejected (procedural)" };

  function readLevels(t) {
    const fall = SYSTEMS[t.system] ? SYSTEMS[t.system].levels : SYSTEMS.state.levels;
    const ls = (Array.isArray(t.levels) ? t.levels : []).filter(x => x && typeof x === "object" && str(x.name)).slice(0, 6)
      .map(x => ({ name: str(x.name), fileDays: days(x.fileDays, 15), answerDays: days(x.answerDays, 30) }));
    return ls.length ? ls : fall.map(x => ({ ...x }));
  }
  function readStep(x) {
    return { level: Math.max(0, Math.min(5, Math.floor(Number(x.level)) || 0)), filedOn: ISO.test(str(x.filedOn)) ? str(x.filedOn) : "", number: str(x.number),
      answeredOn: ISO.test(str(x.answeredOn)) ? str(x.answeredOn) : "", result: RESULT[x.result] ? x.result : "" };
  }
  function read(caseData) {
    const t = caseData && caseData.prisonGrievance && typeof caseData.prisonGrievance === "object" ? caseData.prisonGrievance : {};
    const list = (k, f) => (Array.isArray(t[k]) ? t[k] : []).filter(x => x && typeof x === "object").map(f).filter(Boolean);
    return { facility: str(t.facility), idNumber: str(t.idNumber), system: SYSTEMS[t.system] ? t.system : "", notes: str(t.notes), levels: readLevels(t),
      grievances: list("grievances", x => (str(x.issue) ? { id: str(x.id), issue: str(x.issue), incidentOn: ISO.test(str(x.incidentOn)) ? str(x.incidentOn) : "", people: str(x.people),
        steps: (Array.isArray(x.steps) ? x.steps : []).filter(s => s && typeof s === "object").map(readStep).sort((a, b) => a.level - b.level) } : null)),
      sickCalls: list("sickCalls", x => (str(x.request) ? { id: str(x.id), on: ISO.test(str(x.on)) ? str(x.on) : "", request: str(x.request), answer: str(x.answer) } : null)),
      witnesses: list("witnesses", x => (str(x.name) ? { id: str(x.id), name: str(x.name), number: str(x.number), saw: str(x.saw) } : null)) };
  }
  const save = (caseData, t) => { caseData.prisonGrievance = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("system" in f && str(f.system) && !SYSTEMS[f.system]) return { error: `system is one of: ${Object.keys(SYSTEMS).join(", ")}.` };
    ["facility", "idNumber", "notes"].forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    if ("system" in f) { t.system = str(f.system); if (!("levels" in f) && t.system) t.levels = SYSTEMS[t.system].levels.map(x => ({ ...x })); }
    if (Array.isArray(f.levels)) { t.levels = []; t.levels = readLevels({ levels: f.levels, system: t.system }); }
    save(caseData, t);
    return { record: t };
  }

  function addGrievance(caseData, f = {}) {
    if (!str(f.issue)) return { error: "Say what the grievance is about (for example, denied insulin on May 3)." };
    if (str(f.incidentOn) && !ISO.test(str(f.incidentOn))) return { error: "incidentOn should be YYYY-MM-DD." };
    const t = read(caseData), g = { id: id(), issue: str(f.issue).slice(0, 2000), incidentOn: str(f.incidentOn), people: str(f.people).slice(0, 500), steps: [] };
    t.grievances.push(g);
    save(caseData, t);
    return { grievance: g };
  }
  function updateGrievance(caseData, gid, f = {}) {
    const t = read(caseData), g = t.grievances.find(x => x.id === gid);
    if (!g) return { error: `No grievance ${gid}.` };
    if ("incidentOn" in f && str(f.incidentOn) && !ISO.test(str(f.incidentOn))) return { error: "incidentOn should be YYYY-MM-DD." };
    ["issue", "incidentOn", "people"].forEach(k => { if (k in f) g[k] = str(f[k]); });
    if (!g.issue) return { error: "A grievance needs what it's about." };
    save(caseData, t);
    return { grievance: g };
  }
  /** Records a filing, an answer or a result at one level of a grievance (0 is the first level) */
  function setStep(caseData, gid, level, f = {}) {
    const t = read(caseData), g = t.grievances.find(x => x.id === gid);
    if (!g) return { error: `No grievance ${gid}.` };
    const lv = Math.floor(Number(level));
    if (!(lv >= 0 && lv < t.levels.length)) return { error: `level is 0 to ${t.levels.length - 1}.` };
    for (const k of ["filedOn", "answeredOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("result" in f && str(f.result) && !RESULT[f.result]) return { error: `result is one of: ${Object.keys(RESULT).join(", ")}.` };
    let s = g.steps.find(x => x.level === lv);
    if (!s) { s = readStep({ level: lv }); g.steps.push(s); g.steps.sort((a, b) => a.level - b.level); }
    ["filedOn", "number", "answeredOn", "result"].forEach(k => { if (k in f) s[k] = str(f[k]); });
    save(caseData, t);
    return { step: s };
  }
  function add(caseData, group, f = {}) {
    if (group === "sickCalls") {
      if (!str(f.request)) return { error: "Say what you asked for." };
      if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    } else if (group === "witnesses") { if (!str(f.name)) return { error: "Give the witness's name." }; }
    else return { error: "group is sickCalls or witnesses." };
    const t = read(caseData), x = group === "sickCalls" ? { id: id(), on: str(f.on), request: str(f.request).slice(0, 1000), answer: str(f.answer).slice(0, 1000) }
      : { id: id(), name: str(f.name).slice(0, 200), number: str(f.number).slice(0, 50), saw: str(f.saw).slice(0, 1000) };
    t[group].push(x);
    save(caseData, t);
    return { entry: x };
  }
  function remove(caseData, group, rid) {
    if (!["grievances", "sickCalls", "witnesses"].includes(group)) return { error: "group is grievances, sickCalls or witnesses." };
    const t = read(caseData), n = t[group].length;
    t[group] = t[group].filter(x => x.id !== rid);
    if (t[group].length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /**
   * Where a grievance stands: { stage: "not-filed"|"waiting"|"overdue"|"appeal"|"exhausted"|"resolved"|"rejected",
   *   level, due (the date to file the next step, or the date the answer is due), text }
   */
  function status(caseData, g, { today = todayIso() } = {}) {
    const t = read(caseData), L = t.levels, last = g.steps.filter(s => s.filedOn).slice(-1)[0];
    if (!last) {
      const due = g.incidentOn ? addDays(g.incidentOn, L[0].fileDays) : "";
      return { stage: "not-filed", level: 0, due, text: due ? `File the ${L[0].name} by ${due} (${L[0].fileDays} days after the incident).` : `File the ${L[0].name}; record the incident date to see the deadline.` };
    }
    const lv = L[last.level] || L[L.length - 1], final = last.level >= L.length - 1;
    if (last.result === "granted") return { stage: "resolved", level: last.level, due: "", text: "Granted. If the facility doesn't do what it promised, file a new grievance about that." };
    if (last.result === "rejected") return { stage: "rejected", level: last.level, due: "", text: "Rejected for a procedural reason: fix the problem the rejection names and refile right away, or appeal the rejection if the policy allows. A rejected grievance usually doesn't count as exhausted." };
    if (last.result === "denied" || last.result === "partial" || (last.answeredOn && !last.result)) {
      if (final) return { stage: "exhausted", level: last.level, due: "", text: `Answered at the last level (${lv.name}). This grievance looks exhausted.` };
      const nx = L[last.level + 1], from = last.answeredOn || "";
      const due = from ? addDays(from, nx.fileDays) : "";
      return { stage: "appeal", level: last.level + 1, due, text: due ? `Appeal to the ${nx.name} by ${due} (${nx.fileDays} days after the answer).` : `Appeal to the ${nx.name}; record the answer date to see the deadline.` };
    }
    const answerBy = addDays(last.filedOn, lv.answerDays);
    if (answerBy < today) {
      if (final) return { stage: "exhausted", level: last.level, due: answerBy, text: `No answer at the last level by ${answerBy}. Under many policies (and 28 C.F.R. § 542.18 for federal prisons) no answer in time counts as a denial, so this may count as exhausted.` };
      const nx = L[last.level + 1], due = addDays(answerBy, nx.fileDays);
      return { stage: "overdue", level: last.level + 1, due, text: `No answer by ${answerBy}. Many policies treat that as a denial: appeal to the ${nx.name} by ${due} rather than wait.` };
    }
    return { stage: "waiting", level: last.level, due: answerBy, text: `Filed at the ${lv.name}; the answer is due ${answerBy}.` };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    out.push("If you are in danger or need emergency medical care, tell staff right away and ask for it in writing too; many policies have an emergency grievance with a much shorter answer time.");
    out.push("Before suing about prison or jail conditions, federal law requires using every available step of the grievance process, on time and following the policy's rules (42 U.S.C. § 1997e(a); Woodford v. Ngo, 548 U.S. 81 (2006)). A process that staff block or that is a dead end may not be \"available\" (Ross v. Blake, 578 U.S. 632 (2016)); write down every time you were refused forms or told not to file.");
    out.push("Name the people and describe the problem in each grievance as specifically as the policy allows, so the grievance covers what a lawsuit would raise. Keep a copy of every form, receipt and answer; ask for copies if they take the originals.");
    if (t.system && SYSTEMS[t.system]) out.push(`${SYSTEMS[t.system].label}: time limits from ${SYSTEMS[t.system].cite}. Check them against the facility's current policy; you can change them here.`);
    else out.push("Set the levels and time limits from the facility's grievance policy or handbook (ask the law library or a counselor for a copy).");
    for (const g of t.grievances) {
      const s = status(caseData, g, { today });
      if ((s.stage === "not-filed" || s.stage === "appeal" || s.stage === "overdue") && s.due && s.due < today) out.push(`"${g.issue.slice(0, 60)}": the time to file passed on ${s.due}. File anyway and explain why it's late (many policies allow late filing for good cause); keep the rejection.`);
      else if ((s.stage === "not-filed" || s.stage === "appeal" || s.stage === "overdue") && s.due && s.due <= addDays(today, 3)) out.push(`"${g.issue.slice(0, 60)}": file by ${s.due}.`);
      if (!g.people && s.stage !== "resolved") out.push(`"${g.issue.slice(0, 60)}": no one is named. Name each staff member involved, or describe them if you don't know names.`);
    }
    out.push("A lawsuit from prison has other rules too: a filing fee paid in installments (28 U.S.C. § 1915(b)), limits after three dismissed cases (§ 1915(g)), and no damages for mental or emotional injury without a physical injury (42 U.S.C. § 1997e(e)). Prisoners' rights organizations and the law library can help. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const cell = s => `<td style="border: 1px solid #000; padding: 4px; vertical-align: top;">${s}</td>`;
  const table = (cols, rows) => `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><tbody><tr>${cols.map(c => `<th style="border: 1px solid #000; padding: 4px; text-align: left;">${c}</th>`).join("")}</tr>${rows.join("")}</tbody></table>`;
  const who = (t, name) => `${esc(name || "[Your name]")}${t.idNumber ? `, No. ${esc(t.idNumber)}` : ", [ID number]"}`;

  function grievanceHtml(caseData, gid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), g = t.grievances.find(x => x.id === gid);
    if (!g) return "";
    const s = status(caseData, g, { today }), lv = t.levels[Math.min(s.level, t.levels.length - 1)], prev = g.steps.filter(x => x.filedOn && x.level < s.level);
    return p(`<strong>${esc(lv.name)}</strong>`) + p(`${who(t, name)}. ${esc(t.facility || "[Facility]")}. Date: ${esc(longDate(today))}.`) +
      p("Copy this onto the facility's form if it requires one, and keep a copy.") +
      p(`<strong>What happened:</strong> On ${g.incidentOn ? esc(longDate(g.incidentOn)) : "[date]"}, ${esc(g.issue)}`) +
      p(`<strong>Staff involved:</strong> ${esc(g.people || "[names, or descriptions and shifts]")}.`) +
      (prev.length ? p(`<strong>Earlier steps:</strong> ${prev.map(x => `${esc(t.levels[x.level].name)} filed ${esc(longDate(x.filedOn))}${x.number ? ` (No. ${esc(x.number)})` : ""}${x.answeredOn ? `, answered ${esc(longDate(x.answeredOn))}` : ", no answer"}${x.result ? ` (${esc(RESULT[x.result].toLowerCase())})` : ""}`).join("; ")}. ${s.stage === "overdue" ? "No answer came in the time the policy allows, so I am appealing." : "I disagree with the answer because [why]."}`) : "") +
      p("<strong>What I want:</strong> [what would fix it: medical care, a transfer, a repair, return of property, discipline of staff, a policy change].") +
      p(`Signed: ${esc(name || "[name]")}`);
  }

  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`Grievance Coordinator<br>${esc(t.facility || "[Facility]")}`) +
      p(`<strong>Re: Request for copies of my grievance records: ${who(t, name)}</strong>`) +
      p("Please send me copies of every grievance and appeal I have filed, with the receipts, numbers, the dates received and the answers, and the grievance policy in effect for those dates" +
        (t.grievances.length ? `, including: ${t.grievances.map(g => esc(g.issue.slice(0, 80))).join("; ")}` : "") + ".") +
      p("Please also keep these records and any video and logs of the incidents they describe; they may be needed in a court case.") +
      p("Sincerely,") + p(who(t, name));
  }

  function timelineHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = [];
    for (const g of t.grievances) {
      const s = status(caseData, g, { today });
      rows.push(`<tr>${cell(`<strong>${esc(g.issue)}</strong>${g.incidentOn ? `<br>Incident ${esc(longDate(g.incidentOn))}` : ""}${g.people ? `<br>Staff: ${esc(g.people)}` : ""}`)}${cell(g.steps.filter(x => x.filedOn).map(x => `${esc(t.levels[x.level] ? t.levels[x.level].name : `Level ${x.level + 1}`)}: filed ${esc(longDate(x.filedOn))}${x.number ? `, No. ${esc(x.number)}` : ""}; ${x.answeredOn ? `answered ${esc(longDate(x.answeredOn))}` : "no answer"}${x.result ? ` (${esc(RESULT[x.result].toLowerCase())})` : ""}`).join("<br>") || "Not filed")}${cell(esc(s.stage === "exhausted" ? "Exhausted" : s.text))}</tr>`);
    }
    return p("<strong>Exhaustion of administrative remedies</strong>") +
      p(`${who(t, name)}, ${esc(t.facility || "[facility]")}. Each grievance, every level filed, and the answers, to show the grievance process was used before filing suit (42 U.S.C. § 1997e(a)).`) +
      table(["Grievance", "Steps", "Status"], rows.length ? rows : [`<tr>${cell("[grievance]")}${cell("")}${cell("")}</tr>`]) +
      p("Attach copies of each grievance, receipt and answer. Where staff refused forms or didn't answer, say so and when.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    for (const g of t.grievances) {
      const s = status(caseData, g, { today });
      if (!s.due || s.due < today) continue;
      const lv = t.levels[Math.min(s.level, t.levels.length - 1)];
      const title = s.stage === "waiting" ? `Grievance answer due: ${g.issue.slice(0, 50)}` : `File ${lv.name}: ${g.issue.slice(0, 50)}`;
      if (s.stage === "exhausted" || s.stage === "resolved" || s.stage === "rejected") continue;
      out.push({ id: `pgv-${g.id}-${s.level}-${s.stage}`, type: s.stage === "waiting" ? "event" : "filing", kind: "prison-grievance", title, due: s.due, rule: s.text, steps: [], servedOn: g.incidentOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { SYSTEMS, RESULT, read, set, addGrievance, updateGrievance, setStep, add, remove, status, warnings, grievanceHtml, recordsHtml, timelineHtml, deadlineEntries };
});
