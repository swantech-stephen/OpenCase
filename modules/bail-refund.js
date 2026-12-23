// Bail: getting cash bail or bond collateral back (#981). Cash bail is refunded after the case ends (the bond is
// "exonerated"), sometimes minus fees, fines or restitution. A bail bond company keeps its premium but must return
// collateral once the bond is exonerated. Keeps the bail, who paid, the case outcome, collateral C1.., the requests,
// documents (exhibits), and drafts a refund request to the clerk, a collateral demand and an insurance complaint.
//
//   caseData.bailRefund = { defendant, caseNumber, court, state, kind, amount, paidBy, paidOn, receipt, outcome,
//     outcomeOn, exoneratedOn, refundAskedOn, refundGotOn, refundAmount, deductions, bondCompany, agent, premium,
//     collateral: [{ id: C1, what, value, returnedOn }], collateralAskedOn, responseDays, complaintOn, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.BailRefund) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BailRefund = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { cash: "Cash bail paid to the court", surety: "Bail bond through a bail bond company", property: "Property bond (a lien on real estate)" };
  const OUTCOMES = { pending: "Case still open", dismissed: "Dismissed", acquitted: "Found not guilty", plea: "Plea or conviction, case closed", missed: "Missed court (bail forfeited or at risk)" };
  const FOLLOW_DAYS = 30;
  const DEFAULT_RESPONSE_DAYS = 14;
  const DATES = ["paidOn", "outcomeOn", "exoneratedOn", "refundAskedOn", "refundGotOn", "collateralAskedOn", "complaintOn"];
  const TEXT = ["defendant", "caseNumber", "court", "paidBy", "receipt", "bondCompany", "agent"];
  const MONEY = ["amount", "refundAmount", "deductions", "premium"];
  const TAG = "bail-refund";

  function read(caseData) {
    const t = caseData && caseData.bailRefund && typeof caseData.bailRefund === "object" ? caseData.bailRefund : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "cash", outcome: OUTCOMES[t.outcome] ? t.outcome : "pending", state: str(t.state).toUpperCase().slice(0, 2),
      responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      collateral: (Array.isArray(t.collateral) ? t.collateral : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), value: stored(x.value), returnedOn: date(x.returnedOn) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.bailRefund = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("kind" in f && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if ("outcome" in f && !OUTCOMES[f.outcome]) return { error: `outcome is one of ${Object.keys(OUTCOMES).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "responseDays is a whole number from 1 to 90." }; t.responseDays = n; }
    for (const k of [...TEXT, ...DATES, "kind", "outcome"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addCollateral(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the collateral." };
    if (str(f.returnedOn) && !ISO.test(str(f.returnedOn))) return { error: "returnedOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `C${t.collateral.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, what: str(f.what), value: dollars(f.value), returnedOn: date(f.returnedOn) };
    t.collateral.push(x); save(caseData, t); return { item: x };
  }
  function updateCollateral(caseData, id, f = {}) {
    const t = read(caseData), x = t.collateral.find(c => c.id === id);
    if (!x) return { error: `No collateral ${id}.` };
    if ("returnedOn" in f) { if (str(f.returnedOn) && !ISO.test(str(f.returnedOn))) return { error: "returnedOn should be YYYY-MM-DD." }; x.returnedOn = str(f.returnedOn); }
    save(caseData, t); return { item: x };
  }
  function removeCollateral(caseData, id) { const t = read(caseData), n = t.collateral.length; t.collateral = t.collateral.filter(x => x.id !== id); if (n === t.collateral.length) return { error: `No collateral ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), ended = !["pending", "missed"].includes(t.outcome);
    const start = t.exoneratedOn || (ended ? t.outcomeOn : "");
    const expected = t.kind === "cash" ? Math.max(0, t.amount - t.deductions) : 0;
    const held = t.collateral.filter(c => !c.returnedOn);
    return { ended, expected, short: t.refundGotOn && t.refundAmount && t.refundAmount < expected ? expected - t.refundAmount : 0,
      refundFollowUp: t.kind === "cash" && !t.refundGotOn ? (t.refundAskedOn ? addDays(t.refundAskedOn, FOLLOW_DAYS) : start ? addDays(start, FOLLOW_DAYS) : "") : "",
      held: held.map(c => c.id), heldValue: held.reduce((s, c) => s + c.value, 0),
      collateralDue: t.kind !== "cash" && held.length && t.collateralAskedOn ? addDays(t.collateralAskedOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (t.outcome === "pending") out.push("Bail is usually held until the case ends. When it does, ask the clerk whether the bond has been exonerated (released) and how refunds are paid.");
    if (t.outcome === "missed") out.push("After a missed court date, bail can be forfeited. Many courts set aside a forfeiture if the person returns and a motion is filed in time, often within months. Talk to the defense lawyer or the court right away.");
    if (t.kind === "cash") {
      out.push("Many courts take unpaid fines, fees or restitution out of cash bail before refunding it. Ask for an itemized list of anything deducted.");
      if (t.paidBy && t.defendant && t.paidBy.toLowerCase() !== t.defendant.toLowerCase()) out.push(`${t.paidBy} paid the bail: some courts refund only to the person on the receipt, and some require a form or the original receipt.`);
      if (A.refundFollowUp && today > A.refundFollowUp) out.push(`No refund by ${A.refundFollowUp}: ask the clerk in writing and check the state's unclaimed property list.`);
      if (A.short) out.push(`The refund is ${money(A.short)} less than expected; ask the clerk to explain.`);
    } else {
      out.push("The bail bond premium (often around 10%) is usually not refunded, even when the case is dismissed. Collateral must be returned once the bond is exonerated.");
      if (A.held.length && A.ended && !t.collateralAskedOn) out.push(`Still held: ${A.held.join(", ")}. Get proof the bond was exonerated from the clerk and ask the bond company in writing.`);
      if (A.collateralDue && today > A.collateralDue) out.push(`Collateral not returned by ${A.collateralDue}: you can complain to the state insurance department, which licenses bail agents.`);
      if (t.kind === "property") out.push("For a property bond, ask the court for the release of lien and record it with the county.");
    }
    if (!t.receipt) out.push("Find the bail receipt or bond paperwork; it's usually needed to get money or collateral back.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const re = t => `Re: ${esc(t.defendant) || "[defendant]"}, case ${esc(t.caseNumber) || "[number]"}`;
  function refundHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`Clerk of ${esc(t.court) || "[court]"}`) + p(`${re(t)}<br>Bail paid ${t.paidOn ? longDate(t.paidOn) : "[date]"}${t.amount ? `, ${money(t.amount)}` : ""}${t.receipt ? `, receipt ${esc(t.receipt)}` : ""}`)
      + p(`The case ${t.outcome === "pending" ? "[has ended]" : `ended${t.outcomeOn ? ` on ${longDate(t.outcomeOn)}` : ""} (${esc(OUTCOMES[t.outcome].toLowerCase())})`}${t.exoneratedOn ? ` and the bond was exonerated on ${longDate(t.exoneratedOn)}` : ""}. I ask that the bail be refunded to ${esc(t.paidBy) || "me"}, the person who paid it.`)
      + p("If any amount is deducted, please send an itemized list of what was deducted and why. Please tell me if you need a form or the original receipt.") + sign(name);
  }
  function collateralHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), held = t.collateral.filter(c => A.held.includes(c.id));
    return p(longDate(today)) + p(`To: ${esc(t.bondCompany) || "[bail bond company]"}${t.agent ? `, attention ${esc(t.agent)}` : ""}`) + p(re(t))
      + p(`The bond in this case was exonerated${t.exoneratedOn ? ` on ${longDate(t.exoneratedOn)}` : ""}. Please return the following collateral by ${longDate(addDays(today, t.responseDays))}:`)
      + `<ul>${(held.length ? held : t.collateral).map(c => `<li>${esc(c.what)}${c.value ? ` (${money(c.value)})` : ""}</li>`).join("") || "<li>[collateral]</li>"}</ul>`
      + p("If it isn't returned, I plan to complain to the state insurance department.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.state) || "[state]"} Department of Insurance, bail agent complaints`) + p(`Re: ${esc(t.bondCompany) || "[company]"}${t.agent ? `, agent ${esc(t.agent)}` : ""}`)
      + p(`I posted collateral for a bail bond for ${esc(t.defendant) || "[defendant]"} (case ${esc(t.caseNumber) || "[number]"}). The bond was exonerated${t.exoneratedOn ? ` on ${longDate(t.exoneratedOn)}` : ""}, and I asked for the collateral back${t.collateralAskedOn ? ` on ${longDate(t.collateralAskedOn)}` : ""}. It has not been returned${A.heldValue ? ` (value ${money(A.heldValue)})` : ""}.`)
      + p("I ask the department to review this and help get the collateral returned.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.refundFollowUp) out.push({ id: "bal-refund", type: "deadline", kind: "bail-refund", title: "Follow up on the bail refund", due: A.refundFollowUp, rule: `${FOLLOW_DAYS} days after ${t.refundAskedOn ? "asking" : "the case ended"}`, steps: ["Ask the clerk in writing; check unclaimed property."], servedOn: t.refundAskedOn || t.exoneratedOn || t.outcomeOn, method: "", count: 1, done: false });
    if (A.collateralDue) out.push({ id: "bal-collateral", type: "deadline", kind: "bail-refund", title: `Collateral due back from ${t.bondCompany || "the bond company"}`, due: A.collateralDue, rule: `${t.responseDays} days after asking`, steps: ["If not returned, complain to the state insurance department."], servedOn: t.collateralAskedOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, OUTCOMES, TAG, read, set, addCollateral, updateCollateral, removeCollateral, attachDocs, analysis, warnings, refundHtml, collateralHtml, complaintHtml, deadlineEntries, money };
});
