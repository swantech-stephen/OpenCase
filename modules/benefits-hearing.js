// Public benefits fair hearing (#814): each notice that denied, cut or ended a benefit, the deadline to ask for a hearing,
// the shorter window to keep benefits going while it's decided, the case file, the proof to gather and drafts.
// Program deadlines are defaults to check against the notice, which controls. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BenefitsHearing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PROGRAMS = {
    snap: { label: "SNAP (food stamps)", days: 90, cite: "7 C.F.R. § 273.15(g)", keep: "7 C.F.R. § 273.15(k)" },
    medicaid: { label: "Medicaid", days: 90, cite: "42 C.F.R. § 431.221(d) (up to 90 days; your state may allow fewer)", keep: "42 C.F.R. § 431.230" },
    tanf: { label: "TANF (cash assistance)", days: null, cite: "the state's TANF rules", keep: "the state's TANF rules" },
    housing: { label: "Housing assistance (Section 8, public housing)", days: null, cite: "the housing authority's hearing policy (24 C.F.R. § 982.555 for vouchers)", keep: "the housing authority's policy" },
    childcare: { label: "Child care assistance", days: null, cite: "the state's rules", keep: "the state's rules" },
    other: { label: "Other", days: null, cite: "the program's rules", keep: "the program's rules" }
  };
  const ACTIONS = { denied: "Denied", reduced: "Reduced", ended: "Ended", overpayment: "Overpayment claimed", other: "Other" };
  const RESULTS = { pending: "Not decided", won: "Won", lost: "Lost", settled: "Resolved before the hearing", withdrawn: "Withdrawn" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);

  const TEXT = ["name", "address", "agency", "agencyAddress", "caseNumber"];
  const DATES = ["fileRequestedOn", "fileReceivedOn"];
  function read(caseData) {
    const t = caseData && caseData.benefitsHearing && typeof caseData.benefitsHearing === "object" ? caseData.benefitsHearing : {};
    const out = { notices: arr(t.notices), proof: arr(t.proof) };
    TEXT.concat(DATES).forEach(k => { out[k] = t[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.benefitsHearing || typeof caseData.benefitsHearing !== "object") caseData.benefitsHearing = {};
    return caseData.benefitsHearing;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    TEXT.concat(DATES).forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    return { hearing: read(caseData) };
  }
  const N_DATES = ["noticeOn", "effectiveOn", "requestedOn", "hearingOn"];
  function checkNotice(f) {
    if (f.program && !PROGRAMS[f.program]) return `Program is one of: ${Object.keys(PROGRAMS).join(", ")}.`;
    if (f.action && !ACTIONS[f.action]) return `Action is one of: ${Object.keys(ACTIONS).join(", ")}.`;
    if (f.result && !RESULTS[f.result]) return `Result is one of: ${Object.keys(RESULTS).join(", ")}.`;
    for (const k of N_DATES) if (f[k] && !isDate(f[k])) return `${k} should be YYYY-MM-DD.`;
    if (f.requestDays != null && f.requestDays !== "" && !(Number(f.requestDays) > 0)) return "Days to ask should be a positive number.";
    return "";
  }
  function addNotice(caseData, fields = {}) {
    const bad = checkNotice(fields);
    if (bad) return { error: bad };
    if (!fields.program) return { error: "Which program?" };
    if (!isDate(fields.noticeOn)) return { error: "The date on the notice (YYYY-MM-DD)." };
    const t = store(caseData); t.notices = arr(t.notices);
    const n = { id: nextId(t.notices, "N"), program: fields.program, action: fields.action || "denied", reason: str(fields.reason), amount: str(fields.amount), requestDays: fields.requestDays ? Number(fields.requestDays) : null, keepBenefits: fields.keepBenefits !== false && fields.keepBenefits !== "false", result: fields.result || "pending" };
    N_DATES.forEach(k => { n[k] = str(fields[k]); });
    t.notices.push(n);
    return { notice: n };
  }
  function updateNotice(caseData, id, fields = {}) {
    const n = arr(store(caseData).notices).find(x => x.id === id);
    if (!n) return { error: `No notice ${id}.` };
    const bad = checkNotice(fields);
    if (bad) return { error: bad };
    ["program", "action", "reason", "amount", "result"].concat(N_DATES).forEach(k => { if (fields[k] !== undefined) n[k] = str(fields[k]); });
    if (fields.requestDays !== undefined) n.requestDays = fields.requestDays ? Number(fields.requestDays) : null;
    if (fields.keepBenefits !== undefined) n.keepBenefits = !(fields.keepBenefits === false || fields.keepBenefits === "false");
    return { notice: n };
  }
  function addProof(caseData, { what, have = false } = {}) {
    if (!str(what)) return { error: "What proof?" };
    const t = store(caseData); t.proof = arr(t.proof);
    const p = { id: nextId(t.proof, "P"), what: str(what), have: !!have };
    t.proof.push(p);
    return { proof: p };
  }
  function toggleProof(caseData, id, have) {
    const p = arr(store(caseData).proof).find(x => x.id === id);
    if (!p) return { error: `No proof item ${id}.` };
    p.have = !!have;
    return { proof: p };
  }
  function remove(caseData, list, id) {
    if (!["notices", "proof"].includes(list)) return false;
    const t = store(caseData), before = arr(t[list]).length;
    t[list] = arr(t[list]).filter(x => x.id !== id);
    return t[list].length !== before;
  }

  /** Per notice: the hearing request deadline (if known) and the date to ask to keep benefits (before the effective date) */
  function dates(caseData) {
    return read(caseData).notices.map(n => {
      const p = PROGRAMS[n.program], days = n.requestDays || p.days;
      const keepBy = ["reduced", "ended"].includes(n.action) ? (n.effectiveOn ? addDays(n.effectiveOn, -1) : addDays(n.noticeOn, 10)) : "";
      return { id: n.id, program: n.program, days, requestBy: days ? addDays(n.noticeOn, days) : "", keepBy, requested: !!n.requestedOn };
    });
  }

  const SUGGESTED = {
    snap: ["Pay stubs for the last 30 days", "Rent or mortgage statement", "Utility bills", "Child care and medical costs"],
    medicaid: ["Pay stubs or proof of income", "Proof of household members", "Medical bills or a doctor's letter"],
    tanf: ["Proof of income", "Work activity or exemption records", "Proof of household members"],
    housing: ["The notice and lease", "Rent receipts", "Proof of income", "Letters to and from the housing authority"],
    childcare: ["Work or school schedule", "Proof of income"],
    other: ["Proof of income", "Letters to and from the agency"]
  };
  const suggestedProof = caseData => [...new Set(read(caseData).notices.flatMap(n => SUGGESTED[n.program] || []))];

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    dates(caseData).forEach(d => {
      const n = t.notices.find(x => x.id === d.id), label = PROGRAMS[d.program].label;
      if (!d.requested) {
        if (d.keepBy && d.keepBy >= today && n.keepBenefits) out.push(`${label}: to keep benefits during the appeal, ask for a hearing by ${d.keepBy} (before the change takes effect) and say you want them continued.`);
        if (d.requestBy && d.requestBy < today) out.push(`${label}: the ${d.days}-day deadline to ask for a hearing was ${d.requestBy}. Ask anyway and explain why it's late; some programs accept good cause, or you can reapply.`);
        else if (d.requestBy) out.push(`${label}: ask for a hearing by ${d.requestBy} (${PROGRAMS[d.program].cite}). Your notice controls if it gives a different date.`);
        else out.push(`${label}: the deadline is on your notice (${PROGRAMS[d.program].cite}); enter the number of days.`);
      }
      if (n.keepBenefits && ["reduced", "ended"].includes(n.action) && n.requestedOn && d.keepBy && n.requestedOn > d.keepBy) out.push(`${label}: the hearing was asked for after ${d.keepBy}, so benefits may not continue automatically; ask the agency.`);
      if (n.keepBenefits && ["reduced", "ended"].includes(n.action)) out.push(`${label}: if you keep benefits and lose the hearing, the agency may ask you to repay them.`);
    });
    if (t.notices.length && !t.fileRequestedOn) out.push("Ask for your case file before the hearing; you have a right to see the papers the agency will use.");
    if (t.fileRequestedOn && !t.fileReceivedOn && addDays(t.fileRequestedOn, 10) < today) out.push(`The case file was asked for on ${t.fileRequestedOn} and hasn't come; ask again and tell the hearing officer.`);
    const missing = t.proof.filter(p => !p.have);
    if (missing.length) out.push(`Still to gather: ${missing.map(p => p.what).join(", ")}.`);
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const head = (t, today) => `<p>${esc(fmt(today))}</p><p>${esc(t.name || "[Your name]")}<br>${esc(t.address || "[Your address]")}${t.caseNumber ? `<br>Case number: ${esc(t.caseNumber)}` : ""}</p><p>${esc(t.agency || "[Agency]")}<br>${esc(t.agencyAddress || "[Address on the notice]")}</p>`;

  function requestHtml(caseData, id, { today = todayIso() } = {}) {
    const t = read(caseData), n = t.notices.find(x => x.id === id);
    if (!n) return "";
    const keep = n.keepBenefits && ["reduced", "ended"].includes(n.action);
    return `${head(t, today)}
<p><strong>Re: Request for a fair hearing: ${esc(PROGRAMS[n.program].label)}</strong></p>
<p>I ask for a fair hearing on the notice dated ${esc(fmt(n.noticeOn))} that ${esc(ACTIONS[n.action].toLowerCase())} my ${esc(PROGRAMS[n.program].label)} benefits${n.reason ? ` (reason given: ${esc(n.reason)})` : ""}. I disagree with this decision.</p>
${keep ? "<p><strong>I ask that my benefits continue at the current level until the hearing decision.</strong></p>" : ""}
<p>Please send me a copy of my case file and the evidence the agency will rely on before the hearing. ${t.name ? "I" : "[I]"} need the hearing scheduled at a time I can attend; please contact me by phone or mail. [Note any need for an interpreter or accommodation.]</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}<br>[Phone]</p>`;
  }

  function fileRequestHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    return `${head(t, today)}
<p><strong>Re: Request for my case file before the fair hearing</strong></p>
<p>I have asked for a fair hearing. Please send me, before the hearing, a copy of my complete case file and every document and record the agency will use at the hearing, including the budget or calculation behind the decision.</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}</p>`;
  }

  function statementHtml(caseData, id) {
    const t = read(caseData), n = t.notices.find(x => x.id === id);
    if (!n) return "";
    return `<h2>Hearing statement: ${esc(PROGRAMS[n.program].label)}</h2>
<p><strong>Appellant:</strong> ${esc(t.name || "[Your name]")}${t.caseNumber ? `, case ${esc(t.caseNumber)}` : ""}</p>
<ol>
<li><strong>The decision:</strong> notice dated ${esc(fmt(n.noticeOn))}; benefits ${esc(ACTIONS[n.action].toLowerCase())}${n.amount ? ` (${esc(n.amount)})` : ""}${n.effectiveOn ? `, effective ${esc(fmt(n.effectiveOn))}` : ""}. Reason given: ${esc(n.reason || "[reason]")}.</li>
<li><strong>Why it is wrong:</strong> [the facts the agency got wrong, such as income, household, or a missed document you did send].</li>
<li><strong>Proof:</strong><ul>${t.proof.map(p => `<li>${esc(p.what)}${p.have ? "" : " (still getting)"}</li>`).join("") || "<li>[documents]</li>"}</ul></li>
<li><strong>What I ask for:</strong> reverse the decision${["reduced", "ended"].includes(n.action) ? " and restore benefits back to the date they changed" : n.action === "overpayment" ? " and cancel the overpayment claim" : " and approve benefits from the application date"}.</li>
</ol>
<p><em>Information, not legal advice. Legal aid offices often help with benefits hearings at no cost.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    dates(caseData).forEach(d => {
      const n = t.notices.find(x => x.id === d.id), label = PROGRAMS[d.program].label;
      if (!d.requested && d.keepBy && n.keepBenefits && d.keepBy >= today) out.push({ id: `benefits-keep-${d.id}`, type: "filing", kind: "benefits-hearing", title: `${label}: ask for a hearing to keep benefits`, due: d.keepBy, rule: `${PROGRAMS[d.program].keep}: before the change takes effect`, steps: ["Ask in writing and say you want benefits continued; keep proof."], servedOn: n.noticeOn, method: "", count: 1, done: false });
      if (!d.requested && d.requestBy && d.requestBy >= today) out.push({ id: `benefits-request-${d.id}`, type: "filing", kind: "benefits-hearing", title: `${label}: last day to ask for a hearing`, due: d.requestBy, rule: `${PROGRAMS[d.program].cite}; check the notice`, steps: ["Ask in writing, by phone or online as the notice says; keep proof."], servedOn: n.noticeOn, method: "", count: 1, done: false });
      if (n.hearingOn && n.hearingOn >= today) out.push({ id: `benefits-hearing-${d.id}`, type: "watch", kind: "benefits-hearing", title: `${label}: fair hearing`, due: n.hearingOn, rule: "Hearing date from the agency", steps: ["Bring the notice, your proof and the case file."], servedOn: "", method: "", count: 1, done: false });
    });
    return out;
  }

  return { PROGRAMS, ACTIONS, RESULTS, read, set, addNotice, updateNotice, addProof, toggleProof, remove, dates, suggestedProof, warnings, requestHtml, fileRequestHtml, statementHtml, deadlineEntries };
});
