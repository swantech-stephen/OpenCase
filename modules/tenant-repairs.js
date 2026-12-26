// Tenant repairs and habitability (#805): each problem with photos, written repair requests and the landlord's
// answers, a code inspection, the state's remedies to check, and letters. Remedies such as repair-and-deduct or rent
// withholding have strict steps; this lists them as starting points to check, never as advice to hold back rent.
// Each problem also keeps its follow-up visits (still broken, partly fixed, fixed) with photos; the Repairs phone app
// (#1180) sends new problems, reports and visits, joined to a problem by its key (the phone's) or id.
// Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TenantRepairs = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = {
    GA: { name: "Georgia", duty: "O.C.G.A. § 44-7-13 (landlord must keep the premises in repair)", retaliation: "O.C.G.A. § 44-7-24", remedies: ["Georgia has no repair-and-deduct statute; tenants usually give written notice and then may seek damages or a rent reduction in court.", "A code enforcement inspection can document the problem."], noticeDays: 14 },
    FL: { name: "Florida", duty: "Fla. Stat. § 83.51", retaliation: "Fla. Stat. § 83.64", remedies: ["Rent withholding under Fla. Stat. § 83.60 requires a written 7-day notice to the landlord first (§ 83.56(1)); during an eviction case the rent is usually paid into the court registry.", "Ending the lease after the 7-day notice if the landlord doesn't comply (§ 83.56(1))."], noticeDays: 7 },
    TX: { name: "Texas", duty: "Tex. Prop. Code § 92.052", retaliation: "Tex. Prop. Code § 92.331", remedies: ["Repair and deduct under Tex. Prop. Code § 92.0561 only after the notice steps in § 92.056 and only if rent is current.", "Ending the lease or a court order under § 92.056 and § 92.0563."], noticeDays: 7 },
    CA: { name: "California", duty: "Cal. Civ. Code § 1941.1", retaliation: "Cal. Civ. Code § 1942.5", remedies: ["Repair and deduct under Cal. Civ. Code § 1942: up to one month's rent, no more than twice in 12 months, after reasonable notice (30 days is presumed reasonable).", "Rent withholding is a defense recognized by courts for serious habitability problems; it has risks and steps to follow."], noticeDays: 30 },
    NC: { name: "North Carolina", duty: "N.C. Gen. Stat. § 42-42", retaliation: "N.C. Gen. Stat. § 42-37.1", remedies: ["North Carolina doesn't allow withholding rent on your own; a tenant may ask a court for rent abatement or damages.", "Ask the local housing inspector to inspect."], noticeDays: 14 },
    US: { name: "Another state", duty: "the state's landlord-tenant law and local housing code", retaliation: "the state's retaliation law, if any", remedies: ["Look up the state's landlord-tenant law and the local housing code before using any remedy."], noticeDays: 14 }
  };
  const SEVERITY = { urgent: "Urgent (no heat, water, power, sewage; gas or fire danger)", serious: "Serious (leaks, mold, pests, broken locks)", minor: "Minor" };
  const HOW = { letter: "Letter", email: "Email", text: "Text message", portal: "Online portal", phone: "Phone", person: "In person" };
  const WRITTEN = new Set(["letter", "email", "text", "portal"]);
  const VISIT = { still: "Still broken", partly: "Partly fixed", fixed: "Fixed" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);

  const TEXT = ["landlord", "landlordAddress", "property", "inspectionResult"];
  const DATES = ["inspectionOn", "noticeToVacateOn"];
  function read(caseData) {
    const t = caseData && caseData.tenantRepairs && typeof caseData.tenantRepairs === "object" ? caseData.tenantRepairs : {};
    const out = { state: STATES[t.state] ? t.state : "", rentCurrent: t.rentCurrent !== false, problems: arr(t.problems).map(p => (Array.isArray(p.visits) ? p : { ...p, visits: [] })), requests: arr(t.requests), noticeDays: t.noticeDays || null };
    TEXT.concat(DATES).forEach(k => { out[k] = t[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.tenantRepairs || typeof caseData.tenantRepairs !== "object") caseData.tenantRepairs = {};
    return caseData.tenantRepairs;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    if (fields.state && !STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    TEXT.concat(DATES, ["state"]).forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    if (fields.rentCurrent !== undefined) t.rentCurrent = !(fields.rentCurrent === false || fields.rentCurrent === "false");
    if (fields.noticeDays !== undefined) t.noticeDays = fields.noticeDays === "" || fields.noticeDays == null ? null : Math.max(1, Math.min(60, Number(fields.noticeDays) || 14));
    return { repairs: read(caseData) };
  }
  function addProblem(caseData, { room, what, startedOn, severity = "serious", exhibitIds, key, source } = {}) {
    if (!str(what)) return { error: "What is wrong?" };
    if (!SEVERITY[severity]) return { error: "Severity is urgent, serious or minor." };
    if (startedOn && !isDate(startedOn)) return { error: "The start date should be YYYY-MM-DD." };
    const t = store(caseData); t.problems = arr(t.problems);
    // The phone sends a problem once; sent again, its photos join the one already here
    const same = str(key) && t.problems.find(x => x.key === str(key));
    if (same) { same.exhibitIds = [...new Set([...arr(same.exhibitIds), ...arr(exhibitIds).map(String)])]; return { problem: same, duplicate: true }; }
    const p = { id: nextId(t.problems, "P"), room: str(room), what: str(what), startedOn: startedOn || "", severity, exhibitIds: arr(exhibitIds).map(String), fixedOn: "", visits: [] };
    if (str(key)) p.key = str(key).slice(0, 40);
    if (source === "phone") p.source = "phone";
    t.problems.push(p);
    return { problem: p };
  }
  /** A problem by its id (P3) or the phone's key */
  function findProblem(caseData, ref) {
    const r = str(ref);
    return r ? arr(store(caseData).problems).find(p => p.id === r || (p.key && p.key === r)) || null : null;
  }
  /** A follow-up: on that day it was still broken, partly fixed or fixed (which sets the fixed date) */
  function addVisit(caseData, ref, { on, result = "still", note, exhibitIds, source } = {}) {
    const p = findProblem(caseData, ref);
    if (!p) return { error: `No problem ${str(ref) || "given"}. Add the problem first.` };
    if (!isDate(on)) return { error: "Which day? (YYYY-MM-DD)" };
    if (!VISIT[result]) return { error: "Was it still broken, partly fixed or fixed?" };
    if (!Array.isArray(p.visits)) p.visits = [];
    const v = { on, result, note: str(note).slice(0, 2000), exhibitIds: arr(exhibitIds).map(String) };
    if (source === "phone") v.source = "phone";
    p.visits.push(v);
    p.visits.sort((a, b) => a.on.localeCompare(b.on));
    if (result === "fixed" && (!p.fixedOn || on < p.fixedOn)) p.fixedOn = on;
    if (result !== "fixed" && p.fixedOn && on > p.fixedOn) p.fixedOn = "";   // broken again after it was marked fixed
    return { problem: p, visit: v };
  }
  /** Each problem's history: first reported, fixed, days open (from the first report, or the start, to fixed or today) */
  function timeline(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    return t.problems.map(p => {
      const reqs = t.requests.filter(r => r.problemIds.includes(p.id)).sort((a, b) => a.on.localeCompare(b.on));
      const from = (reqs[0] && reqs[0].on) || p.startedOn || "";
      const until = p.fixedOn || today;
      return { id: p.id, what: p.what, room: p.room, severity: p.severity, startedOn: p.startedOn, firstReported: (reqs[0] && reqs[0].on) || "", reports: reqs.length,
        visits: p.visits.length, lastVisit: p.visits[p.visits.length - 1] || null, fixedOn: p.fixedOn, open: !p.fixedOn,
        daysOpen: from && from <= until ? Math.round((ms(until) - ms(from)) / 86400000) : null, since: (reqs[0] && "reported") || (p.startedOn && "started") || "" };
    });
  }
  function updateProblem(caseData, id, fields = {}) {
    const p = arr(store(caseData).problems).find(x => x.id === id);
    if (!p) return { error: `No problem ${id}.` };
    if (fields.fixedOn && !isDate(fields.fixedOn)) return { error: "The date should be YYYY-MM-DD." };
    if (fields.severity && !SEVERITY[fields.severity]) return { error: "Severity is urgent, serious or minor." };
    ["room", "what", "fixedOn", "severity", "startedOn"].forEach(k => { if (fields[k] !== undefined) p[k] = str(fields[k]); });
    if (fields.exhibitIds !== undefined) p.exhibitIds = arr(fields.exhibitIds).map(String);
    return { problem: p };
  }
  function addRequest(caseData, { on, how = "letter", problemIds, answer, exhibitIds, source } = {}) {
    if (!isDate(on)) return { error: "When did you ask? (YYYY-MM-DD)" };
    if (!HOW[how]) return { error: `How is one of: ${Object.keys(HOW).join(", ")}.` };
    const t = store(caseData); t.requests = arr(t.requests);
    const ids = arr(problemIds).length ? arr(problemIds).map(String) : arr(t.problems).filter(p => !p.fixedOn).map(p => p.id);
    const r = { id: nextId(t.requests, "R"), on, how, problemIds: ids, answer: str(answer) };
    if (arr(exhibitIds).length) r.exhibitIds = arr(exhibitIds).map(String);
    if (source === "phone") r.source = "phone";
    t.requests.push(r);
    return { request: r };
  }
  function remove(caseData, list, id) {
    if (!["problems", "requests"].includes(list)) return false;
    const t = store(caseData), before = arr(t[list]).length;
    t[list] = arr(t[list]).filter(x => x.id !== id);
    return t[list].length !== before;
  }

  /** For each open problem: the first written request and the date a reasonable time runs out */
  function status(caseData) {
    const t = read(caseData), days = t.noticeDays || (STATES[t.state] || STATES.US).noticeDays;
    return t.problems.filter(p => !p.fixedOn).map(p => {
      const reqs = t.requests.filter(r => r.problemIds.includes(p.id)).sort((a, b) => (a.on < b.on ? -1 : 1));
      const written = reqs.find(r => WRITTEN.has(r.how));
      return { id: p.id, what: p.what, severity: p.severity, asked: reqs.length, firstWritten: written ? written.on : "", fixBy: written ? iso(ms(written.on) + days * 86400000) : "", days };
    });
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], out = [], st = status(caseData);
    st.filter(x => !x.firstWritten).forEach(x => out.push(`"${x.what}": no written request yet. Most remedies start from written notice; send a letter or email and keep a copy.`));
    st.filter(x => x.fixBy && x.fixBy < today).forEach(x => out.push(`"${x.what}": asked in writing on ${x.firstWritten}; ${x.days} days have passed.`));
    if (st.some(x => x.severity === "urgent")) out.push("For no heat, water or power, or a gas or fire danger, call the local code enforcement or housing inspector now; many codes require faster repairs for these.");
    if (t.problems.some(p => !p.fixedOn && !p.exhibitIds.length)) out.push("Link dated photos or videos to each problem.");
    if (!t.rentCurrent) out.push("Rent is marked not current. Many remedies, and the protection against retaliation, require rent to be paid.");
    if (t.noticeToVacateOn && t.requests.some(r => r.on <= t.noticeToVacateOn)) out.push(`A notice to vacate came after a repair request. Retaliation may be a defense (${s ? s.retaliation : "the state's retaliation law"}); see Eviction defense.`);
    if (s) out.push(`To check: ${s.duty}. ${s.remedies.join(" ")}`);
    out.push("Don't hold back rent or deduct repairs unless you've followed your state's exact steps; doing it wrong can lead to an eviction.");
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  function requestHtml(caseData, { me = "", today = todayIso(), problemIds } = {}) {
    const t = read(caseData), s = STATES[t.state];
    const days = t.noticeDays || (s || STATES.US).noticeDays;
    const list = t.problems.filter(p => !p.fixedOn && (!arr(problemIds).length || problemIds.includes(p.id)));
    const earlier = t.requests.filter(r => r.problemIds.some(id => list.some(p => p.id === id)));
    return `<p>${esc(fmt(today))}</p><p>${esc(t.landlord || "[Landlord]")}<br>${esc(t.landlordAddress) || "[Address]"}</p>
<p><strong>Re: Request for repairs at ${esc(t.property || "[rental address]")}</strong></p>
<p>I ask that you repair the following problems:</p>
<ol>${list.map(p => `<li>${p.room ? `${esc(p.room)}: ` : ""}${esc(p.what)}${p.startedOn ? ` (since ${esc(fmt(p.startedOn))})` : ""}</li>`).join("") || "<li>[problem]</li>"}</ol>
${earlier.length ? `<p>I reported these before on ${earlier.map(r => `${esc(fmt(r.on))} (${esc(HOW[r.how].toLowerCase())})`).join(", ")}.</p>` : ""}
${list.some(p => p.visits && p.visits.length) ? `<p>Since then: ${list.filter(p => p.visits && p.visits.length).map(p => { const v = p.visits[p.visits.length - 1]; return `${esc(p.what)} was ${esc(VISIT[v.result].toLowerCase())} on ${esc(fmt(v.on))}${v.note ? ` (${esc(v.note)})` : ""}`; }).join("; ")}.</p>` : ""}
<p>Please make the repairs within ${days} days of this letter, by ${esc(fmt(iso(ms(today) + days * 86400000)))}${list.some(p => p.severity === "urgent") ? ", and the urgent items right away" : ""}. Let me know when someone will come; I will give access at reasonable times.${s && t.state !== "US" ? ` This notice is given under ${esc(s.duty)}.` : ""}</p>
<p>Photos are available on request. Please keep this letter with my file.</p>
<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>${esc(t.property || "[Address]")}<br>[Phone and email]</p>`;
  }

  function inspectionHtml(caseData, { me = "", today = todayIso() } = {}) {
    const t = read(caseData);
    const list = t.problems.filter(p => !p.fixedOn);
    return `<p>${esc(fmt(today))}</p><p>Code Enforcement / Housing Inspection<br>[City or county]</p>
<p><strong>Re: Request for a housing code inspection; ${esc(t.property || "[rental address]")}</strong></p>
<p>I rent this home from ${esc(t.landlord || "[landlord]")}. I ask for an inspection of these conditions:</p>
<ol>${list.map(p => `<li>${p.room ? `${esc(p.room)}: ` : ""}${esc(p.what)}</li>`).join("") || "<li>[condition]</li>"}</ol>
<p>${t.requests.length ? `I asked the landlord to repair them on ${t.requests.map(r => esc(fmt(r.on))).join(", ")}, and they have not been fixed.` : "I have asked the landlord to repair them."} Please contact me to arrange a time.</p>
<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Phone and email]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), seen = new Set(), out = [];
    status(caseData).filter(x => x.fixBy && x.fixBy >= today).forEach(x => {
      if (seen.has(x.fixBy)) return;
      seen.add(x.fixBy);
      out.push({ id: `tenant-repair-${x.id}`, type: "watch", kind: "tenant-repair", title: `${t.landlord || "Landlord"}: repairs asked by ${x.fixBy}`, due: x.fixBy, rule: `${x.days} days from the written request of ${x.firstWritten}`, steps: ["If it isn't fixed, write again, ask for an inspection, and check the state's remedies before acting."], servedOn: x.firstWritten, method: "", count: 1, done: false });
    });
    return out;
  }

  return { STATES, SEVERITY, HOW, VISIT, read, set, addProblem, findProblem, addVisit, timeline, updateProblem, addRequest, remove, status, warnings, requestHtml, inspectionHtml, deadlineEntries };
});
