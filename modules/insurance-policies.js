// Insurance policies on file (#1110, part of #1071): every policy in one list (kind, carrier, number, agent, premium,
// how often it renews, renewal date, deductible, limits as the declarations page states them, the declarations page
// as an exhibit) and claims made under each. Renewals feed the deadline list. Quotes what the user entered: no
// coverage opinions. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InsurancePolicies = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = { home: "Homeowners", renters: "Renters", auto: "Auto", health: "Health", life: "Life", disability: "Disability", farm: "Farm", crop: "Crop", business: "Business", liability: "Liability or umbrella", workers: "Workers' comp", other: "Other" };
  const CLAIM_STATUS = { open: "Open", paid: "Paid", denied: "Denied", closed: "Closed" };
  const TAG = "insurance";
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const clean = (v, n = 160) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cents = v => { if (typeof v === "number") return Number.isFinite(v) ? Math.max(0, Math.round(v * 100)) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const addMonths = (iso, n) => { const [y, m, d] = iso.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };

  const list = caseData => (caseData && Array.isArray(caseData.insurancePolicies) ? caseData.insurancePolicies : []).filter(p => p && p.id);
  function fields(input, base) {
    const o = { ...base };
    if ("kind" in input) o.kind = KINDS[input.kind] ? input.kind : "other";
    for (const k of ["carrier", "number", "agent", "agentContact", "insured", "covers"]) if (k in input) o[k] = clean(input[k], k === "covers" ? 240 : 140);
    if ("limits" in input) o.limits = String(input.limits == null ? "" : input.limits).replace(/\r/g, "").trim().slice(0, 1500);
    for (const k of ["premium", "deductible"]) if (k in input) o[k] = cents(input[k]);
    if ("every" in input) o.every = Math.max(0, Math.min(60, Math.round(Number(input.every) || 0)));
    for (const k of ["startedOn", "renewsOn"]) if (k in input) o[k] = ISO.test(String(input[k] || "")) ? input[k] : "";
    if ("decUid" in input) o.decUid = clean(input.decUid, 80);
    if ("cancelledOn" in input) o.cancelledOn = ISO.test(String(input.cancelledOn || "")) ? input.cancelledOn : "";
    return o;
  }
  /** Adds a policy: { kind, carrier, number, agent, agentContact, insured, covers, limits, premium, deductible, every (months), startedOn, renewsOn, decUid } */
  function add(caseData, input = {}) {
    const p = fields({ every: 12, ...input }, { kind: "other", carrier: "", number: "", agent: "", agentContact: "", insured: "", covers: "", limits: "", premium: 0, deductible: 0, every: 12, startedOn: "", renewsOn: "", decUid: "", cancelledOn: "" });
    if (!p.carrier) return { error: "Give the insurance company's name." };
    if (!Array.isArray(caseData.insurancePolicies)) caseData.insurancePolicies = [];
    const id = "IP" + (caseData.insurancePolicies.reduce((m, x) => Math.max(m, Number(String(x.id).slice(2)) || 0), 0) + 1);
    const policy = { id, ...p, claims: [] };
    caseData.insurancePolicies.push(policy);
    return { policy };
  }
  function update(caseData, id, patch = {}) {
    const p = list(caseData).find(x => x.id === id); if (!p) return { error: `No policy ${id}.` };
    const next = fields(patch, p);
    if (!next.carrier) return { error: "The policy needs a company name." };
    Object.assign(p, next);
    return { policy: p };
  }
  function remove(caseData, id) {
    const n = list(caseData).length;
    caseData.insurancePolicies = list(caseData).filter(x => x.id !== id);
    return caseData.insurancePolicies.length < n ? { ok: true } : { error: `No policy ${id}.` };
  }
  /** Moves the renewal date forward one term (after the user renews) */
  function renewed(caseData, id, { premium } = {}) {
    const p = list(caseData).find(x => x.id === id); if (!p) return { error: `No policy ${id}.` };
    if (!p.renewsOn || !p.every) return { error: "Enter the renewal date and how often it renews first." };
    p.renewsOn = addMonths(p.renewsOn, p.every);
    if (premium != null && premium !== "") p.premium = cents(premium);
    return { policy: p };
  }
  /** Records a claim: { on, number, what, status, amount (dollars) } */
  function addClaim(caseData, id, input = {}) {
    const p = list(caseData).find(x => x.id === id); if (!p) return { error: `No policy ${id}.` };
    if (!ISO.test(String(input.on || ""))) return { error: "Enter the date of the loss or claim." };
    if (!clean(input.what)) return { error: "Say what the claim was for." };
    if (!Array.isArray(p.claims)) p.claims = [];
    const all = list(caseData).flatMap(x => x.claims || []);
    const claim = { id: "IC" + (all.reduce((m, c) => Math.max(m, Number(String(c.id).slice(2)) || 0), 0) + 1), on: input.on, number: clean(input.number, 80), what: clean(input.what, 240), status: CLAIM_STATUS[input.status] ? input.status : "open", amount: cents(input.amount) };
    p.claims.push(claim);
    return { claim };
  }
  function updateClaim(caseData, claimId, patch = {}) {
    const p = list(caseData).find(x => (x.claims || []).some(c => c.id === claimId)); if (!p) return { error: `No claim ${claimId}.` };
    const c = p.claims.find(x => x.id === claimId);
    if ("status" in patch) c.status = CLAIM_STATUS[patch.status] ? patch.status : c.status;
    if ("number" in patch) c.number = clean(patch.number, 80);
    if ("amount" in patch) c.amount = cents(patch.amount);
    if ("what" in patch && clean(patch.what)) c.what = clean(patch.what, 240);
    return { claim: c };
  }

  const active = p => !p.cancelledOn;
  function warnings(caseData, { today = todayIso() } = {}) {
    const out = [], ps = list(caseData).filter(active);
    for (const p of ps) {
      const name = `${KINDS[p.kind]} (${p.carrier}${p.number ? ` #${p.number}` : ""})`;
      if (!p.decUid) out.push(`${name}: add the declarations page. It lists what's covered, the limits and the deductible.`);
      if (!p.renewsOn) out.push(`${name}: add the renewal or end date.`);
      else if (p.renewsOn < today) out.push(`${name}: the renewal date ${p.renewsOn} has passed. If you renewed, press Renewed; if not, check with the company whether it's still in force.`);
      else if (p.renewsOn <= addDays(today, 30)) out.push(`${name}: renews ${p.renewsOn}.`);
      for (const c of (p.claims || []).filter(c => c.status === "open" && c.on < addDays(today, -60))) out.push(`${name}: claim${c.number ? ` ${c.number}` : ""} for ${c.what} has been open since ${c.on}.`);
    }
    return out;
  }
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return list(caseData).filter(p => active(p) && p.renewsOn && p.renewsOn >= today).map(p => ({
      type: "deadline", kind: "insurance-policies", id: `ip-renew-${p.id}`, title: `${KINDS[p.kind]} insurance renews: ${p.carrier}${p.number ? ` #${p.number}` : ""}`,
      due: p.renewsOn, servedOn: "", method: "", count: 1, done: false, rule: `Renews every ${p.every || "?"} month${p.every === 1 ? "" : "s"}${p.premium ? `, last premium ${money(p.premium)}` : ""}`,
      steps: ["Read the renewal notice for changes in coverage, limits or price.", "Press Renewed in Records → Insurance policies once it's paid."]
    }));
  }
  function totals(caseData) {
    const ps = list(caseData).filter(active), yearly = p => (p.every ? Math.round(p.premium * 12 / p.every) : p.premium);
    return { policies: ps.length, yearlyPremium: ps.reduce((s, p) => s + yearly(p), 0), openClaims: ps.flatMap(p => (p.claims || []).filter(c => c.status === "open")).length };
  }

  /** A one-page summary of every policy */
  function summaryHtml(caseData, { exhibitId = u => u, today = todayIso() } = {}) {
    const ps = list(caseData).filter(active), t = totals(caseData);
    return `<h2 style="text-align:center;">Insurance Policies</h2><p>As of ${esc(today)}. Coverage and limits as the declarations pages state them; read the policy for its terms.</p>
      <table style="width:100%; border-collapse:collapse; font-size:10pt;" border="1" cellpadding="4"><tr><th>Kind</th><th>Company / number</th><th>Covers</th><th>Agent</th><th>Premium</th><th>Deductible</th><th>Renews</th><th>Declarations</th></tr>
      ${ps.map(p => `<tr><td>${esc(KINDS[p.kind])}</td><td>${esc(p.carrier)}${p.number ? `<br>#${esc(p.number)}` : ""}</td><td>${esc(p.covers)}${p.limits ? `<br><small>${esc(p.limits).replace(/\n/g, "<br>")}</small>` : ""}</td><td>${esc(p.agent)}${p.agentContact ? `<br>${esc(p.agentContact)}` : ""}</td><td style="text-align:right;">${p.premium ? `${money(p.premium)}${p.every ? ` / ${p.every} mo` : ""}` : ""}</td><td style="text-align:right;">${p.deductible ? money(p.deductible) : ""}</td><td>${esc(p.renewsOn)}</td><td>${esc(p.decUid ? exhibitId(p.decUid) : "")}</td></tr>`).join("") || `<tr><td colspan="8">None recorded.</td></tr>`}</table>
      <p>${t.policies} polic${t.policies === 1 ? "y" : "ies"}, about ${money(t.yearlyPremium)} a year in premiums${t.openClaims ? `, ${t.openClaims} open claim${t.openClaims === 1 ? "" : "s"}` : ""}.</p>`;
  }
  /** Policies that match a kind or a word (for other tools: Insurance claim, Crop insurance, Total loss) */
  function find(caseData, { kind = "", text = "" } = {}) {
    const q = String(text).toLowerCase();
    return list(caseData).filter(p => active(p) && (!kind || p.kind === kind) && (!q || [p.carrier, p.number, p.covers, p.limits, KINDS[p.kind]].join(" ").toLowerCase().includes(q)));
  }

  return { KINDS, CLAIM_STATUS, TAG, list, add, update, remove, renewed, addClaim, updateClaim, warnings, deadlineEntries, totals, summaryHtml, find, money };
});
