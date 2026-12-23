// Business entity records (#1101, part of #1071): an LLC, corporation, partnership or nonprofit's state details,
// registered agent, owners, the yearly report to the state, and decisions (meeting minutes or a written consent).
// Licenses go in Dates and renewals (renewals.js) under the business's name. Organization only: no advice about
// entity choice or taxes. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BusinessRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = { llc: "LLC", corporation: "Corporation", partnership: "Partnership", nonprofit: "Nonprofit", sole: "Sole proprietorship", other: "Other" };
  const DECISIONS = { meeting: "Meeting minutes", consent: "Written consent" };
  const TAG = "business";
  const ISO = /^\d{4}-\d{2}-\d{2}$/, MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const clean = (v, n = 200) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const text = (v, n = 4000) => String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, n);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = v => { const n = Number(String(v == null ? "" : v).replace(/[%\s]/g, "")); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n * 100) / 100)) : 0; };
  const mmdd = v => { const s = clean(v, 10); if (MD.test(s)) return s; if (ISO.test(s)) return s.slice(5); return ""; };

  function read(caseData) {
    const b = caseData && caseData.businessRecords && typeof caseData.businessRecords === "object" ? caseData.businessRecords : {};
    return { entities: Array.isArray(b.entities) ? b.entities.filter(x => x && x.id) : [], decisions: Array.isArray(b.decisions) ? b.decisions.filter(x => x && x.id) : [] };
  }
  function store(caseData) {
    if (!caseData.businessRecords || typeof caseData.businessRecords !== "object") caseData.businessRecords = {};
    const b = caseData.businessRecords;
    if (!Array.isArray(b.entities)) b.entities = [];
    if (!Array.isArray(b.decisions)) b.decisions = [];
    return b;
  }
  const nextId = (list, p) => p + (list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(p.length)) || 0), 0) + 1);

  function entityFields(input, base = {}) {
    const o = { ...base };
    if ("name" in input) o.name = clean(input.name, 140);
    if ("kind" in input) o.kind = KINDS[input.kind] ? input.kind : "other";
    if ("state" in input) o.state = clean(input.state, 40);
    if ("number" in input) o.number = clean(input.number, 60);
    if ("formedOn" in input) o.formedOn = ISO.test(String(input.formedOn || "")) ? input.formedOn : "";
    if ("agent" in input) o.agent = clean(input.agent, 140);
    if ("agentAddress" in input) o.agentAddress = clean(input.agentAddress, 240);
    if ("reportDue" in input) o.reportDue = mmdd(input.reportDue);
    if ("agreementOnFile" in input) o.agreementOnFile = !!input.agreementOnFile;
    if ("notes" in input) o.notes = text(input.notes, 1000);
    return o;
  }
  /** Adds a business: { name, kind, state, number, formedOn, agent, agentAddress, reportDue (MM-DD), agreementOnFile } */
  function addEntity(caseData, input = {}) {
    const e = entityFields({ kind: "llc", ...input }, { name: "", kind: "llc", state: "", number: "", formedOn: "", agent: "", agentAddress: "", reportDue: "", agreementOnFile: false, notes: "" });
    if (!e.name) return { error: "Give the business's name as the state has it." };
    const b = store(caseData), entity = { id: nextId(b.entities, "BE"), ...e, owners: [], reportsFiled: [] };
    b.entities.push(entity);
    return { entity };
  }
  function updateEntity(caseData, id, patch = {}) {
    const e = read(caseData).entities.find(x => x.id === id); if (!e) return { error: `No business ${id}.` };
    const next = entityFields(patch, e);
    if (!next.name) return { error: "The business needs a name." };
    Object.assign(e, next);
    return { entity: e };
  }
  /** Adds or updates an owner by name: { name, share (percent), role } */
  function setOwner(caseData, id, input = {}) {
    const e = read(caseData).entities.find(x => x.id === id); if (!e) return { error: `No business ${id}.` };
    const name = clean(input.name, 120); if (!name) return { error: "Give the owner's name." };
    if (!Array.isArray(e.owners)) e.owners = [];
    let o = e.owners.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!o) { o = { name, share: 0, role: "" }; e.owners.push(o); }
    if ("share" in input) o.share = pct(input.share);
    if ("role" in input) o.role = clean(input.role, 80);
    return { owner: o };
  }
  function removeOwner(caseData, id, name) {
    const e = read(caseData).entities.find(x => x.id === id); if (!e) return { error: `No business ${id}.` };
    const before = (e.owners || []).length;
    e.owners = (e.owners || []).filter(x => x.name.toLowerCase() !== String(name || "").toLowerCase());
    return e.owners.length < before ? { ok: true } : { error: `No owner named ${name}.` };
  }

  /** The yearly report: this year's due date unless it's already filed, then next year's */
  function nextReport(e, today = todayIso()) {
    if (!e.reportDue) return null;
    const y = Number(today.slice(0, 4)), filed = new Set((e.reportsFiled || []).map(String));
    const due = yr => `${yr}-${e.reportDue === "02-29" && !(yr % 4 === 0 && (yr % 100 !== 0 || yr % 400 === 0)) ? "02-28" : e.reportDue}`;
    if (!filed.has(String(y))) return { year: y, due: due(y), overdue: due(y) < today };
    return { year: y + 1, due: due(y + 1), overdue: false };
  }
  function markReportFiled(caseData, id, year) {
    const e = read(caseData).entities.find(x => x.id === id); if (!e) return { error: `No business ${id}.` };
    const yr = Number(year); if (!Number.isInteger(yr) || yr < 1900 || yr > 2200) return { error: "Give the year the report was for, like 2026." };
    if (!Array.isArray(e.reportsFiled)) e.reportsFiled = [];
    if (!e.reportsFiled.includes(yr)) e.reportsFiled.push(yr);
    e.reportsFiled.sort();
    return { entity: e };
  }

  function decisionFields(input, base = {}) {
    const o = { ...base };
    if ("kind" in input) o.kind = DECISIONS[input.kind] ? input.kind : "meeting";
    if ("on" in input) o.on = ISO.test(String(input.on || "")) ? input.on : "";
    if ("title" in input) o.title = clean(input.title, 160);
    if ("text" in input) o.text = text(input.text);
    if ("present" in input) o.present = (Array.isArray(input.present) ? input.present : String(input.present || "").split(/[,;\n]/)).map(x => clean(x, 120)).filter(Boolean).slice(0, 40);
    if ("signed" in input) o.signed = !!input.signed;
    return o;
  }
  /** Records a decision: { kind: meeting|consent, on, title, text (what was decided), present (names), signed } */
  function addDecision(caseData, entityId, input = {}) {
    const e = read(caseData).entities.find(x => x.id === entityId); if (!e) return { error: `No business ${entityId}.` };
    const d = decisionFields({ kind: "meeting", ...input }, { kind: "meeting", on: "", title: "", text: "", present: [], signed: false });
    if (!d.on) return { error: "Enter the date of the decision." };
    if (!d.title) return { error: "Give the decision a short title, like \"Open a bank account\"." };
    const b = store(caseData), decision = { id: nextId(b.decisions, "BD"), entityId, ...d };
    b.decisions.push(decision);
    return { decision };
  }
  function updateDecision(caseData, id, patch = {}) {
    const d = read(caseData).decisions.find(x => x.id === id); if (!d) return { error: `No decision ${id}.` };
    Object.assign(d, decisionFields(patch, d));
    return { decision: d };
  }
  function remove(caseData, id) {
    const b = store(caseData);
    if (/^BE\d+$/.test(id)) {
      const n = b.entities.length; b.entities = b.entities.filter(x => x.id !== id);
      if (b.entities.length === n) return { error: `No business ${id}.` };
      b.decisions = b.decisions.filter(x => x.entityId !== id);
      return { ok: true };
    }
    const n = b.decisions.length; b.decisions = b.decisions.filter(x => x.id !== id);
    return b.decisions.length < n ? { ok: true } : { error: `Nothing with id ${id}.` };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    for (const e of t.entities) {
      const r = nextReport(e, today), owners = e.owners || [], total = owners.reduce((s, o) => s + o.share, 0);
      if (r && r.overdue) out.push(`${e.name}: the ${r.year} report to the state was due ${r.due} and isn't marked filed. Check the state's business search for its standing.`);
      if (!e.reportDue && e.kind !== "sole") out.push(`${e.name}: add the yearly report's due date (from the state's business site) so it lands on the deadline list.`);
      if (!e.agent && e.kind !== "sole") out.push(`${e.name}: no registered agent recorded.`);
      if (owners.length && Math.abs(total - 100) > 0.01) out.push(`${e.name}: owners' shares add up to ${total}%, not 100%.`);
      if (!owners.length && e.kind !== "nonprofit") out.push(`${e.name}: no owners recorded.`);
      if (!e.agreementOnFile && ["llc", "partnership", "corporation"].includes(e.kind)) out.push(`${e.name}: mark where the ${e.kind === "corporation" ? "bylaws are" : e.kind === "llc" ? "operating agreement is" : "partnership agreement is"} kept, or add it as a document.`);
      for (const d of t.decisions.filter(x => x.entityId === e.id && !x.signed)) out.push(`${e.name}: "${d.title}" (${d.on}) isn't marked signed.`);
    }
    return out;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return read(caseData).entities.map(e => ({ e, r: nextReport(e, today) })).filter(x => x.r).map(({ e, r }) => ({
      type: "deadline", kind: "business-records", id: `be-report-${e.id}`, title: `${e.name}: ${r.year} report to the state${e.state ? ` (${e.state})` : ""}`,
      due: r.due, servedOn: "", method: "", count: 1, done: false, rule: "Yearly report or statement to keep the business in good standing (check the state's business site)",
      steps: ["File it on the state's business site.", "Mark it filed in Records → Business records."]
    }));
  }

  /** Meeting minutes or a written consent, ready to print and sign */
  function decisionHtml(caseData, id) {
    const t = read(caseData), d = t.decisions.find(x => x.id === id); if (!d) return "";
    const e = t.entities.find(x => x.id === d.entityId) || { name: "", owners: [] }, owners = e.owners || [];
    const body = d.text ? d.text.split(/\n+/).map(p => `<p>${esc(p)}</p>`).join("") : "<p>[What was decided]</p>";
    const sign = (owners.length ? owners.map(o => o.name) : d.present.length ? d.present : [""]).map(n => `<p style="margin-top:28px;">______________________________<br>${esc(n || "Name")}${owners.find(o => o.name === n)?.role ? `, ${esc(owners.find(o => o.name === n).role)}` : ""}<br>Date: ____________</p>`).join("");
    if (d.kind === "consent") {
      return `<h2 style="text-align:center;">Written Consent of the ${e.kind === "corporation" ? "Directors" : "Members"} of ${esc(e.name)}</h2>
        <p>The undersigned, being all of the ${e.kind === "corporation" ? "directors" : "members"} of ${esc(e.name)}${e.state ? `, a ${esc(e.state)} ${esc(KINDS[e.kind] || "")}` : ""}, consent to the following action without a meeting, effective ${esc(d.on)}:</p>
        <h3>${esc(d.title)}</h3>${body}${sign}`;
    }
    return `<h2 style="text-align:center;">Minutes of a Meeting of ${esc(e.name)}</h2>
      <p><strong>Date:</strong> ${esc(d.on)}</p>
      <p><strong>Present:</strong> ${d.present.length ? d.present.map(esc).join(", ") : "[Names]"}</p>
      <h3>${esc(d.title)}</h3>${body}
      <p>There being no further business, the meeting was adjourned.</p>${sign}`;
  }

  return { KINDS, DECISIONS, TAG, read, addEntity, updateEntity, setOwner, removeOwner, nextReport, markReportFiled, addDecision, updateDecision, remove, warnings, deadlineEntries, decisionHtml };
});
