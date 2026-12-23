// Child support changes (#820). The current order, both parents' incomes then and now, parenting days, insurance and
// child care, and the state's test for asking the court to change the amount (a percentage change in the guideline
// amount, time since the order, or a substantial change in circumstances). It doesn't compute support: the court's or
// agency's worksheet does. Tracks income proof and drafts a petition outline, a request for an agency review and a
// checklist for the financial affidavit. Kept as:
//
//   caseData.childSupport = { state, county, role: payer|receiver, orderOn, orderAmount (cents a month), children,
//     then: { me, other, days, insurance, childCare }, now: { ... } (incomes cents a month), worksheetAmount (cents,
//     from the state's calculator), reason, proof: [{ id, label, done }], filedOn, hearingOn, reviewOn }
//
// Pure logic with no DOM code, shared by the browser (window.ChildSupport) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChildSupport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const addYears = (d, n) => { const [y, m, day] = d.split("-").map(Number); const t = new Date(Date.UTC(y + n, m - 1, day)); if (t.getUTCDate() !== day) t.setUTCDate(0); return t.toISOString().slice(0, 10); };
  const arr = v => (Array.isArray(v) ? v : []);

  // pct: guideline amount differs from the order by at least this share; dollars: or by this much; years: since the order
  const STATES = {
    GA: { name: "Georgia", law: "O.C.G.A. § 19-6-15(k)", pct: null, dollars: null, years: 2, test: "a substantial change in either parent's income or financial status or the child's needs; by petition, generally not within 2 years of the last change unless an exception applies" },
    FL: { name: "Florida", law: "Fla. Stat. § 61.30(1)(b)", pct: 15, dollars: 5000, years: null, test: "a guideline amount at least 15% or $50 a month different from the order (whichever is greater) is a basis to modify" },
    TX: { name: "Texas", law: "Tex. Fam. Code § 156.401", pct: 20, dollars: 10000, years: 3, test: "a material and substantial change, or 3 years since the order and a guideline amount 20% or $100 different" },
    NC: { name: "North Carolina", law: "N.C. Gen. Stat. § 50-13.7; N.C. Child Support Guidelines", pct: 15, dollars: null, years: 3, test: "a substantial change; 3 years since the order and a 15% difference creates a presumption" },
    CA: { name: "California", law: "Cal. Fam. Code § 3651", pct: null, dollars: null, years: null, test: "a material change in circumstances; a change can only go back to the date the request was filed" },
    US: { name: "Another state", law: "the state's child support guidelines", pct: null, dollars: null, years: null, test: "most states require a substantial or material change, and some use a percentage test" }
  };
  const PROOF = ["Last 3 pay stubs", "Last 2 tax returns with W-2s and 1099s", "Proof of job loss, reduced hours or new job", "Health insurance cost for the children", "Child care receipts", "Proof of parenting time (calendar or order)", "Financial affidavit (court form)"];
  const SIDE = ["me", "other", "days", "insurance", "childCare"];

  function read(caseData) {
    const t = caseData && caseData.childSupport && typeof caseData.childSupport === "object" ? caseData.childSupport : {};
    const side = s => Object.fromEntries(SIDE.map(k => [k, Number((s || {})[k]) || 0]));
    return { state: STATES[t.state] ? t.state : "", county: str(t.county), role: t.role === "receiver" ? "receiver" : "payer", orderOn: str(t.orderOn), orderAmount: Number(t.orderAmount) || 0,
      children: Number(t.children) || 0, then: side(t.then), now: side(t.now), worksheetAmount: Number(t.worksheetAmount) || 0, reason: str(t.reason),
      proof: arr(t.proof), filedOn: str(t.filedOn), hearingOn: str(t.hearingOn), reviewOn: str(t.reviewOn) };
  }
  function store(caseData) {
    if (!caseData.childSupport || typeof caseData.childSupport !== "object") caseData.childSupport = {};
    return caseData.childSupport;
  }

  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.role && !["payer", "receiver"].includes(f.role)) return { error: "Role is payer or receiver." };
    for (const k of ["orderOn", "filedOn", "hearingOn", "reviewOn"]) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData), upd = {};
    for (const k of ["orderAmount", "worksheetAmount"]) if (f[k] !== undefined) { const c = cents(f[k]); if (Number.isNaN(c)) return { error: `${k} should be a number.` }; upd[k] = c; }
    for (const when of ["then", "now"]) if (f[when] && typeof f[when] === "object") {
      const s = { ...(t[when] || {}) };
      for (const k of SIDE) if (f[when][k] !== undefined) {
        const v = k === "days" ? Number(f[when][k]) : cents(f[when][k]);
        if (!Number.isFinite(v) || v < 0 || (k === "days" && v > 366)) return { error: `${when}.${k} should be ${k === "days" ? "days a year (0 to 366)" : "an amount a month"}.` };
        s[k] = v;
      }
      upd[when] = s;
    }
    if (f.children !== undefined) { const n = Number(f.children); if (!Number.isInteger(n) || n < 0) return { error: "Children should be a whole number." }; upd.children = n; }
    for (const k of ["state", "county", "role", "orderOn", "reason", "filedOn", "hearingOn", "reviewOn"]) if (f[k] !== undefined) upd[k] = str(f[k]);
    Object.assign(t, upd);
    if (!arr(t.proof).length) t.proof = PROOF.map((label, i) => ({ id: `P${i + 1}`, label, done: false }));
    return { support: read(caseData) };
  }
  function toggleProof(caseData, id, done) {
    const p = arr(store(caseData).proof).find(x => x.id === id);
    if (!p) return { error: `No item ${id}.` };
    p.done = done === undefined ? !p.done : !!done;
    return { proof: p };
  }
  function addProof(caseData, label) {
    if (!str(label)) return { error: "What's the document?" };
    const t = store(caseData); t.proof = arr(t.proof);
    const p = { id: `P${t.proof.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`, label: str(label), done: false };
    t.proof.push(p);
    return { proof: p };
  }

  const pctChange = (a, b) => (a ? Math.round(((b - a) / a) * 1000) / 10 : null);

  /** What changed since the order, and how it compares with the state's test */
  function changes(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state];
    const out = { me: pctChange(t.then.me, t.now.me), other: pctChange(t.then.other, t.now.other), combined: pctChange(t.then.me + t.then.other, t.now.me + t.now.other),
      days: t.now.days - t.then.days, insurance: t.now.insurance - t.then.insurance, childCare: t.now.childCare - t.then.childCare, guidelineDiff: null, guidelinePct: null, meetsPct: null, yearsOk: null, eligibleOn: "" };
    if (t.worksheetAmount && t.orderAmount) {
      out.guidelineDiff = t.worksheetAmount - t.orderAmount;
      out.guidelinePct = pctChange(t.orderAmount, t.worksheetAmount);
      // Florida: 15% or $50, whichever is greater, so both; Texas: 20% or $100, either
      const byPct = s && s.pct != null && Math.abs(out.guidelinePct) >= s.pct, byDollars = s && s.dollars != null && Math.abs(out.guidelineDiff) >= s.dollars;
      if (s && s.pct != null) out.meetsPct = t.state === "FL" ? byPct && byDollars : byPct || byDollars;
    }
    if (s && s.years && t.orderOn) { out.eligibleOn = addYears(t.orderOn, s.years); out.yearsOk = out.eligibleOn <= today; }
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], c = changes(caseData, { today }), out = [];
    if (!t.state) out.push("Pick the state; each has its own test for changing support.");
    if (!t.orderOn || !t.orderAmount) out.push("Enter the date and monthly amount of the current order.");
    if (!t.now.me && !t.now.other) out.push("Enter both parents' monthly gross income now, and at the time of the order if you know it.");
    if (!t.worksheetAmount) out.push("Run the state's child support calculator with today's numbers and enter its result; the comparison uses it.");
    if (s && c.guidelinePct != null && s.pct != null) out.push(c.meetsPct ? `The calculator amount is ${Math.abs(c.guidelinePct)}% ${c.guidelineDiff > 0 ? "above" : "below"} the order, which meets the ${s.pct}% figure in ${s.law}.` : `The calculator amount is only ${Math.abs(c.guidelinePct)}% different; ${s.law} looks for ${s.pct}%${s.dollars ? ` or ${money(s.dollars)}` : ""}. Other changes may still count.`);
    if (s && c.yearsOk === false) out.push(`The order is from ${longDate(t.orderOn)}; ${s.law} looks at ${s.years} years (${longDate(c.eligibleOn)}) unless there's a substantial change.`);
    if (t.role === "payer" && c.me != null && c.me < 0) out.push("Keep paying the current amount until a new order is signed; unpaid support usually can't be erased later. Ask for the change to start from the filing date.");
    if (t.role === "payer" && c.me != null && c.me < 0) out.push("If income dropped by choice (quitting, taking less work), courts often use what you could earn instead.");
    const left = t.proof.filter(p => !p.done);
    if (left.length && t.state) out.push(`Proof still to gather: ${left.map(p => p.label).join(", ")}.`);
    if (s) out.push(`Test to check: ${s.test} (${s.law}). The child support agency can often review the order for free.`);
    return out;
  }

  function petitionOutlineHtml(caseData) {
    const t = read(caseData), s = STATES[t.state] || STATES.US, c = changes(caseData);
    const line = (k, label) => (t.then[k] || t.now[k] ? `<li>${label}: ${k === "days" ? `${t.then[k]} → ${t.now[k]} days a year` : `${money(t.then[k])} → ${money(t.now[k])} a month`}</li>` : "");
    return `<h2>Outline: petition to modify child support</h2>
<p><em>Use the court's form if it has one. This lists what such a petition usually covers.</em></p>
<ol>
<li><strong>The order:</strong> entered ${esc(longDate(t.orderOn) || "[date]")}${t.county ? ` in ${esc(t.county)} County` : ""}, ${t.orderAmount ? `${money(t.orderAmount)} a month` : "[amount]"} for ${t.children || "[number of]"} child${t.children === 1 ? "" : "ren"}.</li>
<li><strong>What changed:</strong><ul>${line("me", t.role === "payer" ? "Petitioner's income (paying parent)" : "Petitioner's income")}${line("other", "Other parent's income")}${line("days", "Parenting time")}${line("insurance", "Children's health insurance")}${line("childCare", "Child care")}</ul>${t.reason ? `<p>${esc(t.reason)}</p>` : ""}</li>
${c.guidelinePct != null ? `<li><strong>Guidelines:</strong> applying the guidelines to current figures gives ${money(t.worksheetAmount)} a month, ${Math.abs(c.guidelinePct)}% ${c.guidelineDiff > 0 ? "more" : "less"} than the order (worksheet attached).</li>` : ""}
<li><strong>Request:</strong> modify support to the guideline amount, effective from the date of filing, and update the health insurance and child care provisions.</li>
</ol>
<p><em>${esc(s.law)}. Attach the financial affidavit and worksheet the court requires. Information, not legal advice.</em></p>`;
  }
  function reviewRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>[Child support agency]<br>[Address]</p>
<p><strong>Re: Request for review of child support order${t.county ? `, ${esc(t.county)} County` : ""} [case number]</strong></p>
<p>I ask the agency to review and adjust the child support order entered ${esc(longDate(t.orderOn) || "[date]")}, currently ${t.orderAmount ? `${money(t.orderAmount)} a month` : "[amount]"}. Since then, ${esc(t.reason || "circumstances have changed")}. I can provide pay stubs, tax returns and other records on request.</p>
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address and phone]</p>`;
  }
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (t.hearingOn && t.hearingOn >= today) out.push({ id: "support-hearing", type: "watch", kind: "child-support", title: "Child support hearing", due: t.hearingOn, rule: "Hearing date from the court", steps: ["Bring the financial affidavit, pay stubs, tax returns and the worksheet."], servedOn: "", method: "", count: 1, done: false });
    if (t.reviewOn && t.reviewOn >= today) out.push({ id: "support-review", type: "watch", kind: "child-support", title: "Child support agency review", due: t.reviewOn, rule: "Date from the agency", steps: ["Send the agency the income records it asked for."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }
  return { STATES, PROOF, read, set, toggleProof, addProof, changes, warnings, petitionOutlineHtml, reviewRequestHtml, deadlineEntries, money };
});
