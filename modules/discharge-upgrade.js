// Military discharge upgrade (#1037): veterans with a general, other-than-honorable or bad-conduct discharge can apply
// to their service's Discharge Review Board (DD Form 293, within 15 years of separation) or Board for Correction of
// Military/Naval Records (DD Form 149). Under the Hagel (2014), Kurta (2017) and Wilkie (2018) guidance the boards give
// liberal consideration when PTSD, TBI, another mental health condition or military sexual trauma may have played a
// part. Keeps the service (branch, entered, separated, characterization, narrative reason, separation and
// reenlistment codes), the conditions, the records in hand, the records request, each application A1.. to a board,
// and documents (exhibits). Flags the 15-year review board limit, a court-martial discharge only a correction board
// can reach, liberal consideration, records to request and the next step after a denial. Drafts an SF-180 records
// request, a personal statement outline and an application cover letter.
//
//   caseData.dischargeUpgrade = { branch, enteredOn, separatedOn, characterization, reason, codes, courtMartial,
//     conditions: { ptsd, tbi, mh, mst }, records: { dd214, str, ompf, va }, requestedOn,
//     applications: [{ id, board, filedOn, decidedOn, result }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.DischargeUpgrade) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DischargeUpgrade = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addYears = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCFullYear(x.getUTCFullYear() + n); return x.toISOString().slice(0, 10); };
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";

  const BRANCHES = {
    army: { label: "Army", drb: "Army Discharge Review Board", bcmr: "Army Board for Correction of Military Records" },
    navy: { label: "Navy", drb: "Naval Discharge Review Board", bcmr: "Board for Correction of Naval Records" },
    marines: { label: "Marine Corps", drb: "Naval Discharge Review Board", bcmr: "Board for Correction of Naval Records" },
    airforce: { label: "Air Force", drb: "Air Force Discharge Review Board", bcmr: "Air Force Board for Correction of Military Records" },
    spaceforce: { label: "Space Force", drb: "Air Force Discharge Review Board", bcmr: "Air Force Board for Correction of Military Records" },
    coastguard: { label: "Coast Guard", drb: "Coast Guard Discharge Review Board", bcmr: "Board for Correction of Military Records of the Coast Guard" } };
  const CHARACTER = { honorable: "Honorable", general: "General (under honorable conditions)", oth: "Other than honorable", bcd: "Bad conduct", dd: "Dishonorable", uncharacterized: "Uncharacterized" };
  const CONDITIONS = { ptsd: "PTSD", tbi: "Traumatic brain injury", mh: "Other mental health condition", mst: "Military sexual trauma" };
  const RECORDS = { dd214: "DD-214 (all copies)", str: "Service treatment records", ompf: "Personnel file (OMPF)", va: "VA medical records" };
  const BOARDS = { drb: "Discharge Review Board (DD Form 293)", bcmr: "Board for Correction of Records (DD Form 149)" };
  const RESULTS = { pending: "Pending", granted: "Granted", partial: "Partly granted", denied: "Denied" };
  const TAG = "discharge-upgrade";
  const DRB_YEARS = 15;

  function read(caseData) {
    const t = caseData && caseData.dischargeUpgrade && typeof caseData.dischargeUpgrade === "object" ? caseData.dischargeUpgrade : {};
    const flags = (o, map) => Object.fromEntries(Object.keys(map).map(k => [k, !!(o && o[k] === true)]));
    return { branch: BRANCHES[t.branch] ? t.branch : "army", enteredOn: date(t.enteredOn), separatedOn: date(t.separatedOn), characterization: CHARACTER[t.characterization] ? t.characterization : "general",
      reason: str(t.reason), codes: str(t.codes), courtMartial: t.courtMartial === true, conditions: flags(t.conditions, CONDITIONS), records: flags(t.records, RECORDS), requestedOn: date(t.requestedOn),
      applications: (Array.isArray(t.applications) ? t.applications : []).filter(x => x && x.id).map(x => ({ id: str(x.id), board: BOARDS[x.board] ? x.board : "drb", filedOn: date(x.filedOn), decidedOn: date(x.decidedOn), result: RESULTS[x.result] ? x.result : "pending" })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.dischargeUpgrade = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["enteredOn", "separatedOn", "requestedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("branch" in f && str(f.branch) && !BRANCHES[f.branch]) return { error: `branch is one of ${Object.keys(BRANCHES).join(", ")}.` };
    if ("characterization" in f && str(f.characterization) && !CHARACTER[f.characterization]) return { error: `characterization is one of ${Object.keys(CHARACTER).join(", ")}.` };
    for (const k of ["enteredOn", "separatedOn", "requestedOn", "reason", "codes"]) if (k in f) t[k] = str(f[k]);
    if ("branch" in f) t.branch = str(f.branch) || "army";
    if ("characterization" in f) t.characterization = str(f.characterization) || "general";
    if ("courtMartial" in f) t.courtMartial = yes(f.courtMartial);
    for (const [k, map] of [["conditions", CONDITIONS], ["records", RECORDS]]) if (f[k] && typeof f[k] === "object") for (const c of Object.keys(f[k])) { if (!map[c]) return { error: `${k} are ${Object.keys(map).join(", ")}.` }; t[k][c] = yes(f[k][c]); }
    return { record: save(caseData, t) };
  }
  function checkApp(f) {
    for (const k of ["filedOn", "decidedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("board" in f && str(f.board) && !BOARDS[f.board]) return "board is drb or bcmr.";
    if ("result" in f && str(f.result) && !RESULTS[f.result]) return `result is one of ${Object.keys(RESULTS).join(", ")}.`;
    return "";
  }
  function addApplication(caseData, f = {}) {
    const bad = checkApp(f); if (bad) return { error: bad };
    const t = read(caseData), x = { id: `A${t.applications.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, board: str(f.board) || "drb", filedOn: str(f.filedOn), decidedOn: str(f.decidedOn), result: str(f.result) || "pending" };
    t.applications.push(x); save(caseData, t); return { item: x };
  }
  function updateApplication(caseData, id, f = {}) {
    const t = read(caseData), x = t.applications.find(y => y.id === id);
    if (!x) return { error: `No application ${id}.` };
    const bad = checkApp(f); if (bad) return { error: bad };
    for (const k of ["board", "filedOn", "decidedOn", "result"]) if (k in f) x[k] = str(f[k]) || { board: "drb", result: "pending" }[k] || "";
    save(caseData, t); return { item: x };
  }
  function removeApplication(caseData, id) {
    const t = read(caseData), n = t.applications.length;
    t.applications = t.applications.filter(y => y.id !== id);
    if (t.applications.length === n) return { error: `No application ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), B = BRANCHES[t.branch];
    const drbBy = t.separatedOn ? addYears(t.separatedOn, DRB_YEARS) : "";
    const drbOpen = !!drbBy && today <= drbBy, cm = t.courtMartial || t.characterization === "dd";
    const drbDenied = t.applications.some(x => x.board === "drb" && x.result === "denied"), granted = t.applications.some(x => x.result === "granted");
    const board = cm || !drbOpen || drbDenied ? "bcmr" : "drb";
    return { drbBy, drbOpen, drbSoon: drbOpen && addYears(today, 1) >= drbBy, courtMartial: cm, liberal: Object.values(t.conditions).some(Boolean),
      missing: Object.keys(RECORDS).filter(k => !t.records[k]), board, boardName: B[board], form: board === "drb" ? "DD Form 293" : "DD Form 149", drbDenied, granted };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (t.characterization === "honorable") out.push("An honorable discharge can still be reviewed for the narrative reason or codes; enter what you want changed.");
    if (!t.separatedOn) out.push("Enter the separation date from the DD-214; it sets the 15-year limit for the Discharge Review Board.");
    if (A.courtMartial) out.push(`A discharge from a court-martial can't be changed by the Discharge Review Board (except clemency for a special court-martial). Apply to the ${BRANCHES[t.branch].bcmr}.`);
    else if (A.drbSoon) out.push(`The Discharge Review Board limit is ${longDate(A.drbBy)}, 15 years after separation. Apply before then on DD Form 293; after it, only the correction board can review.`);
    else if (t.separatedOn && !A.drbOpen) out.push(`More than 15 years since separation, so apply to the ${BRANCHES[t.branch].bcmr} on DD Form 149. Its 3-year limit is usually waived in the interest of justice.`);
    if (A.liberal) out.push(`You marked ${Object.keys(CONDITIONS).filter(k => t.conditions[k]).map(k => CONDITIONS[k]).join(", ")}. The boards must give liberal consideration (Hagel 2014, Kurta 2017 memos): explain how the condition relates to what led to the discharge, with records or statements.`);
    if (A.missing.length) out.push(`Records you don't have yet: ${A.missing.map(k => RECORDS[k]).join(", ")}. ${t.requestedOn ? `You asked on ${longDate(t.requestedOn)}.` : "Request them on Standard Form 180 (VA records through the VA)."}`);
    if (A.drbDenied) out.push(`The Discharge Review Board denied it. Next: the ${BRANCHES[t.branch].bcmr} (DD Form 149), or ask the review board to reconsider with new evidence.`);
    out.push("Veterans service organizations and law school veterans clinics help with discharge upgrades for free.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, last four of SSN, service number]")}`);
  const service = t => `${BRANCHES[t.branch].label}${t.enteredOn ? `, entered ${longDate(t.enteredOn)}` : ""}${t.separatedOn ? `, separated ${longDate(t.separatedOn)}` : ""}; ${CHARACTER[t.characterization]}${t.reason ? `; narrative reason: ${esc(t.reason)}` : ""}`;

  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), want = A.missing.filter(k => k !== "va");
    return p(longDate(today)) + p("To: National Personnel Records Center (Standard Form 180 attached)") + p("Re: Request for my military records")
      + p(`Service: ${service(t)}.`) + p("I am the veteran and ask for copies of:") + ul((want.length ? want : ["dd214", "str", "ompf"]).map(k => RECORDS[k]))
      + p("I need them to apply for a discharge upgrade.") + sign(name);
  }
  function statementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), conds = Object.keys(CONDITIONS).filter(k => t.conditions[k]).map(k => CONDITIONS[k]);
    return p(`Personal statement of ${esc(name) || "[your name]"}`) + p(`Service: ${service(t)}.`)
      + p("1. Why I joined and how I served: [assignments, deployments, awards, good evaluations].")
      + (conds.length ? p(`2. What happened to me: [the events, and the ${conds.join(", ")}, with dates].`) + p("3. How that affected my conduct: [what changed, and the link to the events that led to the discharge]. The boards give liberal consideration to this link.") : p("2. What led to the discharge: [the events, in order, and why the discharge is unfair or out of proportion]."))
      + p(`${conds.length ? 4 : 3}. My life since: [work, school, family, treatment, community service, character letters].`)
      + p(`${conds.length ? 5 : 4}. What I ask: [the characterization, narrative reason and codes I ask for].`)
      + p(`For the ${esc(A.boardName)} (${A.form}).`);
  }
  function applicationHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(A.boardName)}`) + p(`Re: Application for discharge upgrade (${A.form})`)
      + p(`Service: ${service(t)}${t.codes ? `; codes: ${esc(t.codes)}` : ""}.`)
      + p(`I ask the board to upgrade my discharge to honorable and change the narrative reason and codes${A.liberal ? ", giving liberal consideration under the Hagel, Kurta and Wilkie guidance because a mental health condition, brain injury or military sexual trauma played a part" : ""}.`)
      + p("Enclosed:") + ul([`${A.form}`, "Personal statement", "DD-214", ...Object.keys(RECORDS).filter(k => t.records[k] && k !== "dd214").map(k => RECORDS[k]), "Character letters and post-service records"])
      + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return A.drbOpen && !A.courtMartial && !A.granted ? [{ id: "dsu-drb", type: "deadline", kind: "discharge-upgrade", title: `Discharge Review Board limit (${BRANCHES[t.branch].label})`, due: A.drbBy,
      rule: "15 years after separation (10 U.S.C. 1553)", steps: ["Apply on DD Form 293 before this date; after it, use the correction board (DD Form 149)."], servedOn: t.separatedOn, method: "", count: 1, done: false }] : [];
  }

  return { BRANCHES, CHARACTER, CONDITIONS, RECORDS, BOARDS, RESULTS, TAG, read, set, addApplication, updateApplication, removeApplication, attachDocs, analysis, warnings, recordsHtml, statementHtml, applicationHtml, deadlineEntries };
});
