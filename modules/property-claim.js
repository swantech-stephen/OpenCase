// Homeowners or renters insurance claim (#1030): property insurers delay, underpay or deny claims after fire, water,
// wind, theft or other losses and depreciate contents heavily. Keeps the policy (insurer, number, kind, replacement
// cost or actual cash value, limits, deductible, the suit-limitation period), the loss and the claim (reported,
// acknowledged, proof of loss sent, decision), additional living expenses, each contents item I1.. (what, age, cost,
// replacement cost, paid, depreciation held back, replaced) and documents (exhibits). Flags no acknowledgment or
// decision in the usual window, depreciation a replacement-cost policy should pay once items are replaced, a denial
// that cites no policy language, the suit deadline and appraisal when only the amount is disputed. Drafts a proof of
// loss cover letter with the inventory, a claim file request, an appraisal demand and an insurance department complaint.
//
//   caseData.propertyClaim = { insurer, policyNo, kind, valuation, limitContents, deductible, suitYears, lossOn, cause,
//     reportedOn, claimNo, adjuster, ackOn, proofOn, decision, decidedOn, citesPolicy, ale, alePaid,
//     items: [{ id, what, age, cost, rcv, paid, held, replaced }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.PropertyClaim) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PropertyClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const addYears = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCFullYear(x.getUTCFullYear() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[^\d.]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };

  const KINDS = { home: "Homeowners", renters: "Renters", condo: "Condo" };
  const VALUATION = { rcv: "Replacement cost", acv: "Actual cash value" };
  const CAUSES = { fire: "Fire or smoke", water: "Water", wind: "Wind or hail", theft: "Theft or vandalism", other: "Other" };
  const DECISIONS = { "": "No decision yet", paid: "Paid in full", partial: "Paid in part", denied: "Denied" };
  // Most states follow the NAIC model claim-handling rules; these are typical, not every state's.
  const ACK_DAYS = 15, DECIDE_DAYS = 40, NEAR = 60;
  const TAG = "property-claim";
  const DATES = ["lossOn", "reportedOn", "ackOn", "proofOn", "decidedOn"];

  function read(caseData) {
    const t = caseData && caseData.propertyClaim && typeof caseData.propertyClaim === "object" ? caseData.propertyClaim : {};
    const out = { insurer: str(t.insurer), policyNo: str(t.policyNo), kind: KINDS[t.kind] ? t.kind : "home", valuation: VALUATION[t.valuation] ? t.valuation : "rcv",
      limitContents: stored(t.limitContents), deductible: stored(t.deductible), suitYears: num(t.suitYears), cause: CAUSES[t.cause] ? t.cause : "",
      claimNo: str(t.claimNo), adjuster: str(t.adjuster), decision: DECISIONS[t.decision] ? t.decision : "", citesPolicy: t.citesPolicy === true,
      ale: stored(t.ale), alePaid: stored(t.alePaid),
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), age: num(x.age), cost: stored(x.cost), rcv: stored(x.rcv),
        paid: stored(x.paid), held: stored(x.held), replaced: x.replaced === true })),
      docs: uids(t.docs) };
    for (const k of DATES) out[k] = date(t[k]);
    return out;
  }
  const save = (caseData, t) => { caseData.propertyClaim = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["kind", KINDS], ["valuation", VALUATION], ["cause", CAUSES], ["decision", DECISIONS]])
      if (k in f && str(f[k]) && !(str(f[k]) in map)) return { error: `${k} is one of ${Object.keys(map).filter(Boolean).join(", ")}.` };
    for (const k of ["insurer", "policyNo", "claimNo", "adjuster", "cause", "decision", ...DATES]) if (k in f) t[k] = str(f[k]);
    if ("kind" in f) t.kind = str(f.kind) || "home";
    if ("valuation" in f) t.valuation = str(f.valuation) || "rcv";
    for (const k of ["limitContents", "deductible", "ale", "alePaid"]) if (k in f) t[k] = dollars(f[k]);
    if ("suitYears" in f) t.suitYears = num(f.suitYears);
    if ("citesPolicy" in f) t.citesPolicy = f.citesPolicy === true || f.citesPolicy === "true" || f.citesPolicy === "yes";
    return { record: save(caseData, t) };
  }
  const nextId = list => `I${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;
  function applyItem(x, f) {
    if ("what" in f) x.what = str(f.what);
    if ("age" in f) x.age = num(f.age);
    for (const k of ["cost", "rcv", "paid", "held"]) if (k in f) x[k] = dollars(f[k]);
    if ("replaced" in f) x.replaced = f.replaced === true || f.replaced === "true" || f.replaced === "yes";
  }
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Enter what the item was." };
    const t = read(caseData), x = { id: nextId(t.items), what: "", age: 0, cost: 0, rcv: 0, paid: 0, held: 0, replaced: false };
    applyItem(x, f); t.items.push(x); save(caseData, t); return { item: x };
  }
  function updateItem(caseData, id, f = {}) {
    const t = read(caseData), x = t.items.find(y => y.id === id);
    if (!x) return { error: `No item ${id}.` };
    applyItem(x, f); save(caseData, t); return { item: x };
  }
  function removeItem(caseData, id) {
    const t = read(caseData), n = t.items.length;
    t.items = t.items.filter(y => y.id !== id);
    if (t.items.length === n) return { error: `No item ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), sum = k => t.items.reduce((s, x) => s + x[k], 0);
    const ackBy = t.reportedOn ? addDays(t.reportedOn, ACK_DAYS) : "", decideBy = t.proofOn ? addDays(t.proofOn, DECIDE_DAYS) : "";
    const suitBy = t.lossOn && t.suitYears ? addYears(t.lossOn, t.suitYears) : "";
    const value = x => x.rcv || x.cost;
    // Depreciation held back on an item replaced under a replacement-cost policy is owed once you show the receipt.
    const owedHeld = t.valuation === "rcv" ? t.items.filter(x => x.replaced && x.held > 0).map(x => x.id) : [];
    const short = t.items.filter(x => value(x) && (x.paid || t.decision) && x.paid + x.held < value(x)).map(x => x.id);
    const claimed = t.items.reduce((s, x) => s + value(x), 0);
    return { claimed, paid: sum("paid"), held: sum("held"), heldOwed: t.items.filter(x => owedHeld.includes(x.id)).reduce((s, x) => s + x.held, 0), owedHeld, short,
      overLimit: !!t.limitContents && claimed > t.limitContents, aleOwed: Math.max(0, t.ale - t.alePaid),
      ackBy, noAck: !!ackBy && !t.ackOn && today > ackBy, decideBy, noDecision: !!decideBy && !t.decision && today > decideBy,
      noCite: t.decision === "denied" && !t.citesPolicy, appraisal: t.decision === "partial",
      suitBy, suitNear: !!suitBy && today <= suitBy && addDays(today, NEAR) >= suitBy, suitPassed: !!suitBy && today > suitBy };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.insurer || !t.lossOn) out.push("Enter the insurer, the date of the loss and whether the policy pays replacement cost or actual cash value (it's on the declarations page).");
    if (!t.reportedOn && t.lossOn) out.push("Report the claim in writing as soon as you can; most policies require prompt notice and steps to protect the property from more damage.");
    if (A.noAck) out.push(`No acknowledgment since you reported the claim on ${longDate(t.reportedOn)}. Insurers are usually expected to acknowledge within about ${ACK_DAYS} days; ask in writing for the adjuster's name and the claim number.`);
    if (A.noDecision) out.push(`No decision since your proof of loss on ${longDate(t.proofOn)}. Many states expect a decision within about 30 to 40 days of a complete proof of loss; ask in writing what is missing.`);
    if (A.owedHeld.length) out.push(`${A.owedHeld.join(", ")}: replaced, with ${money(A.heldOwed)} of depreciation held back. A replacement-cost policy usually pays that once you send the receipts; ask for it.`);
    if (A.short.length) out.push(`${A.short.join(", ")}: paid less than the replacement cost, even counting depreciation held back. Ask how each was valued.`);
    if (A.noCite) out.push("The denial doesn't quote the policy language it relies on. Ask in writing for the specific provision and the claim file.");
    if (A.appraisal) out.push("If you agree the loss is covered but not on the amount, most policies have an appraisal clause: each side picks an appraiser and an umpire settles the difference.");
    if (A.aleOwed) out.push(`Additional living expenses of ${money(A.aleOwed)} not yet paid. Keep receipts for the extra cost of living elsewhere (rent, hotel, meals beyond normal, mileage).`);
    if (A.overLimit) out.push(`The contents claimed (${money(A.claimed)}) are above the contents limit (${money(t.limitContents)}).`);
    if (A.suitPassed) out.push(`The policy's ${t.suitYears}-year suit limit from the loss passed on ${longDate(A.suitBy)}. Some states extend it; check before giving up.`);
    else if (A.suitBy) out.push(`The policy's suit limit: a lawsuit must be filed by ${longDate(A.suitBy)} (${t.suitYears} year${t.suitYears === 1 ? "" : "s"} from the loss). Negotiating doesn't stop it.${A.suitNear ? " That's soon." : ""}`);
    else if (t.lossOn) out.push("Find the policy's \"suit against us\" clause; many limit a lawsuit to 1 or 2 years from the loss.");
    out.push("Claim-handling rules vary by state; your state insurance department takes complaints and publishes its rules.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const head = (t, today, to, re) => p(longDate(today)) + p(`To: ${to}`) + p(`Re: ${re}${t.policyNo ? `, policy ${esc(t.policyNo)}` : ""}${t.claimNo ? `, claim ${esc(t.claimNo)}` : ""}${t.lossOn ? `, loss of ${longDate(t.lossOn)}` : ""}`);
  const table = t => `<table style="border-collapse:collapse;width:100%"><tr>${["Item", "Age", "Cost", "Replacement cost"].map(h => `<th style="border:1px solid #000;padding:4px;text-align:left">${h}</th>`).join("")}</tr>${t.items.map(x =>
    `<tr>${[esc(x.what), x.age ? `${x.age} yr` : "", x.cost ? money(x.cost) : "", x.rcv ? money(x.rcv) : ""].map(c => `<td style="border:1px solid #000;padding:4px">${c}</td>`).join("")}</tr>`).join("")}</table>`;

  function proofHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return head(t, today, `${esc(t.insurer) || "[insurer]"}${t.adjuster ? `, attention ${esc(t.adjuster)}` : ""}`, "Proof of loss")
      + p(`Enclosed is my proof of loss for the ${t.cause ? esc(CAUSES[t.cause].toLowerCase()) + " " : ""}loss on ${longDate(t.lossOn) || "[date]"}. The contents claimed total ${money(A.claimed)}${t.ale ? `, and additional living expenses so far are ${money(t.ale)}` : ""}.`)
      + (t.items.length ? table(t) : p("[inventory]"))
      + p("Please confirm you received this proof of loss, tell me in writing of anything else you need, and give me your decision.") + sign(name);
  }
  function fileHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, esc(t.insurer) || "[insurer]", "Request for the claim file and policy")
      + p("Please send me:") + ul(["a complete certified copy of my policy, with the declarations page and all endorsements",
        "the specific policy language you rely on for any denial or reduction of my claim",
        "the adjuster's report, estimates, photos and any expert or contractor reports about my loss",
        "how each contents item was valued and depreciated"])
      + p("Please respond within 30 days.") + sign(name);
  }
  function appraisalHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return head(t, today, esc(t.insurer) || "[insurer]", "Demand for appraisal")
      + p(`We disagree on the amount of the loss. You have paid ${money(A.paid)} on contents I value at ${money(A.claimed)}. Under the policy's appraisal provision, I demand appraisal.`)
      + p("My appraiser is [name, contact]. Please name your appraiser within the time the policy allows so the two can select an umpire.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), issues = [];
    if (A.noAck) issues.push(`no acknowledgment of my claim reported on ${longDate(t.reportedOn)}`);
    if (A.noDecision) issues.push(`no decision since my proof of loss on ${longDate(t.proofOn)}`);
    if (A.noCite) issues.push("a denial that does not cite the policy language it relies on");
    if (A.owedHeld.length) issues.push(`${money(A.heldOwed)} in depreciation withheld on items I have replaced`);
    if (A.short.length) issues.push("contents paid at less than replacement cost without explanation");
    if (A.aleOwed) issues.push(`${money(A.aleOwed)} in additional living expenses not paid`);
    return head(t, today, "State Department of Insurance, consumer complaints", `${esc(t.insurer) || "[insurer]"}: ${esc(KINDS[t.kind].toLowerCase())} claim`)
      + p(`I filed a claim for a loss on ${longDate(t.lossOn) || "[date]"}. The problems:`) + ul(issues.length ? issues : ["[what went wrong]"])
      + p("I ask the department to review how this claim has been handled.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    const d = (id, title, due, rule, steps, servedOn) => out.push({ id, type: "deadline", kind: "property-claim", title, due, rule, steps, servedOn, method: "", count: 1, done: false });
    if (A.ackBy && !t.ackOn) d("prc-ack", "Insurer acknowledgment expected", A.ackBy, `About ${ACK_DAYS} days after the claim is reported (typical)`, ["Ask in writing for the adjuster and the claim number."], t.reportedOn);
    if (A.decideBy && !t.decision) d("prc-decision", "Insurer decision expected", A.decideBy, `About 30 to ${DECIDE_DAYS} days after a complete proof of loss (typical)`, ["Ask in writing what is missing; consider an insurance department complaint."], t.proofOn);
    if (A.suitBy && today <= A.suitBy) d("prc-suit", "Policy suit limit", A.suitBy, `${t.suitYears} year${t.suitYears === 1 ? "" : "s"} from the loss (policy)`, ["A lawsuit over the claim must be filed by this date; negotiating doesn't stop it."], t.lossOn);
    return out;
  }

  return { KINDS, VALUATION, CAUSES, DECISIONS, TAG, read, set, addItem, updateItem, removeItem, attachDocs, analysis, warnings, proofHtml, fileHtml, appraisalHtml, complaintHtml, deadlineEntries, money };
});
