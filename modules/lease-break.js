// Breaking a lease early (#961). Some reasons are protected in many places (domestic violence, military orders under
// the federal SCRA, some health or disability reasons, a unit that isn't livable), and in many states a landlord must
// try to re-rent instead of charging all the rent left on the lease. This keeps the lease, the reason and its proof
// (exhibits), the notice the lease or law needs, the rent exposure with and without re-renting, and drafts the
// notice, a move-out inspection request and a letter asking how the landlord is re-renting.
//
//   caseData.leaseBreak = { landlord, address, state, leaseEnd, rent (cents), deposit (cents), rentDueDay,
//     earlyClause, earlyFee (cents), noticeDays, reason, noticeSentOn, moveOutOn, rerentAskedOn, rerentedOn,
//     newRent (cents), landlordClaim (cents), proof: [uid], notes }
//
// Pure logic with no DOM code, shared by the browser (window.LeaseBreak) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LeaseBreak = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  /** Rent for the days between two dates at a monthly rent (30.4 days a month), rounded to the cent */
  const rentFor = (from, to, rent) => (from && to && to > from ? Math.round(rent * daysBetween(from, to) / 30.4) : 0);

  const REASONS = {
    military: { label: "Military orders (SCRA)", proof: "A copy of the military orders (PCS, deployment of 90 days or more, or entry into service)", plain: "The federal Servicemembers Civil Relief Act lets a servicemember end a home lease with written notice and a copy of the orders. With monthly rent, it ends 30 days after the next rent due date after the notice is delivered." },
    dv: { label: "Domestic violence, sexual assault or stalking", proof: "A protective order, police report, or a statement from a qualified third party, as your state allows", plain: "Many states let a survivor end a lease early with written notice and proof. The notice period and the proof accepted vary by state." },
    health: { label: "Health, disability or moving to care", proof: "A doctor's letter or admission paperwork", plain: "Some states let older tenants or people with a disability end a lease to move into care, and a landlord may have to consider a reasonable accommodation." },
    unlivable: { label: "Unit not livable / landlord won't repair", proof: "Repair requests, photos and inspection reports", plain: "When serious repairs aren't made, some states let a tenant leave after written notice. Follow the steps in Repairs and habitability first." },
    job: { label: "Job, school or family move", proof: "", plain: "Usually not a protected reason, but the lease may have an early termination clause, and the landlord may still have to try to re-rent." },
    other: { label: "Other", proof: "", plain: "" }
  };
  const DATES = ["leaseEnd", "noticeSentOn", "moveOutOn", "rerentAskedOn", "rerentedOn"];
  const TEXT = ["landlord", "address", "earlyClause", "notes"];
  const MONEY = ["rent", "deposit", "earlyFee", "newRent", "landlordClaim"];

  function read(caseData) {
    const t = caseData && caseData.leaseBreak && typeof caseData.leaseBreak === "object" ? caseData.leaseBreak : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), reason: REASONS[t.reason] ? t.reason : "", noticeDays: Number.isInteger(t.noticeDays) && t.noticeDays >= 0 ? t.noticeDays : 0,
      rentDueDay: Number.isInteger(t.rentDueDay) && t.rentDueDay >= 1 && t.rentDueDay <= 28 ? t.rentDueDay : 1, proof: uids(t.proof) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.leaseBreak = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("reason" in f && str(f.reason) && !REASONS[f.reason]) return { error: `reason is one of ${Object.keys(REASONS).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const [k, lo, hi] of [["noticeDays", 0, 365], ["rentDueDay", 1, 28]]) if (k in f) {
      const n = Number(str(f[k])); if (str(f[k]) && (!Number.isInteger(n) || n < lo || n > hi)) return { error: `${k} is a whole number from ${lo} to ${hi}.` };
      t[k] = str(f[k]) ? n : (k === "rentDueDay" ? 1 : 0);
    }
    for (const k of [...TEXT, ...DATES, "reason"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function attachProof(caseData, list = []) { const t = read(caseData); t.proof = uids([...t.proof, ...list]); save(caseData, t); return { proof: t.proof }; }
  const TAG = "lease-break";

  /** Under the SCRA, with monthly rent: 30 days after the first rent due date after the notice is delivered */
  function scraEnd(noticeOn, dueDay = 1) {
    if (!ISO.test(str(noticeOn))) return "";
    const [y, m, d] = noticeOn.split("-").map(Number);
    const next = d < dueDay ? new Date(Date.UTC(y, m - 1, dueDay)) : new Date(Date.UTC(y, m, dueDay));
    return addDays(next.toISOString().slice(0, 10), 30);
  }

  /** The dates that matter and the rent at stake: all of it, after re-renting, and the lease's early fee */
  function analysis(caseData) {
    const t = read(caseData);
    const noticeBy = t.moveOutOn && t.noticeDays ? addDays(t.moveOutOn, -t.noticeDays) : "";
    const ends = t.reason === "military" && t.noticeSentOn ? scraEnd(t.noticeSentOn, t.rentDueDay) : "";
    const from = ends && (!t.moveOutOn || ends > t.moveOutOn) ? ends : t.moveOutOn;
    const remaining = rentFor(from, t.leaseEnd, t.rent);
    const untilRerent = t.rerentedOn ? rentFor(from, t.rerentedOn < t.leaseEnd ? t.rerentedOn : t.leaseEnd, t.rent) : 0;
    const shortfall = t.rerentedOn && t.newRent < t.rent && t.rerentedOn < t.leaseEnd ? rentFor(t.rerentedOn, t.leaseEnd, t.rent - t.newRent) : 0;
    const withRerent = t.rerentedOn ? untilRerent + shortfall : 0;
    return { noticeBy, scraEnd: ends, from, remaining, withRerent, earlyFee: t.earlyFee, claimOver: t.landlordClaim && t.rerentedOn ? Math.max(0, t.landlordClaim - withRerent) : 0 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [], R = REASONS[t.reason];
    if (!t.leaseEnd || !t.rent) out.push("Add the lease end date and the monthly rent to see what's at stake.");
    if (!t.reason) out.push("Choose the reason you need to leave: some reasons are protected by law.");
    if (R && R.plain) out.push(R.plain);
    if (R && R.proof && !t.proof.length) out.push(`Add proof: ${R.proof}. Keep copies of everything you give the landlord.`);
    if (A.noticeBy && !t.noticeSentOn) out.push(today > A.noticeBy ? `The notice was due ${A.noticeBy} (${t.noticeDays} days before moving out); send it now and move the date if you can.` : `Send written notice by ${A.noticeBy} (${t.noticeDays} days before moving out): ${daysBetween(today, A.noticeBy)} days left.`);
    if (A.scraEnd) out.push(`Under the SCRA, the lease ends ${A.scraEnd} (30 days after the next rent due date after the notice).`);
    if (t.earlyFee && A.remaining) out.push(`The lease's early termination fee (${money(t.earlyFee)}) vs. the rent left (${money(A.remaining)}): ${t.earlyFee < A.remaining ? "the fee is less" : "the rent left is less"}.`);
    else if (A.remaining) out.push(`Rent left on the lease after you move: about ${money(A.remaining)}. In many states the landlord must try to re-rent, and can only charge for the time the unit sits empty and reasonable costs.`);
    if (t.moveOutOn && !t.rerentAskedOn && today >= t.moveOutOn && !t.rerentedOn) out.push("Ask the landlord in writing what they're doing to re-rent the unit (listings, showings, asking rent). Offer to help find a replacement tenant.");
    if (A.claimOver) out.push(`The landlord claims ${money(t.landlordClaim)}, about ${money(A.claimOver)} more than the rent until re-rented plus any lower new rent (${money(A.withRerent)}).`);
    if (t.moveOutOn) out.push("Ask for a move-out inspection, take dated photos and video when you leave, return the keys in writing, and give your forwarding address for the deposit.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.landlord) || "[landlord or property manager]"}`) + p(`Re: ${re}, ${esc(t.address) || "[address]"}`);
  const sign = name => p(`${esc(name) || "[your name]"}<br>[forwarding address, phone, email]`);
  function noticeHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    const why = t.reason === "military" ? `I am a servicemember and have received military orders. Under the Servicemembers Civil Relief Act, 50 U.S.C. § 3955, I am ending the lease. A copy of my orders is enclosed. The lease ends ${A.scraEnd ? longDate(A.scraEnd) : "30 days after the next rent due date after you receive this notice"}.`
      : t.reason === "dv" ? "I am ending the lease early for my safety, under the protections my state gives survivors of domestic violence, sexual assault or stalking. Proof is enclosed. Please keep this information confidential."
      : t.reason === "health" ? "I am ending the lease early for health reasons. Documentation is enclosed. If needed, please treat this as a request for a reasonable accommodation."
      : t.reason === "unlivable" ? "I am ending the lease because the unit is not livable and the repairs I asked for in writing were not made. Copies of my requests are enclosed."
      : t.earlyClause ? `I am ending the lease early under its early termination provision (${esc(t.earlyClause)}).` : "I need to end the lease early.";
    return head(t, today, "Notice of early lease termination")
      + p(why) + p(`I will move out by ${t.moveOutOn ? longDate(t.moveOutOn) : "[date]"} and return the keys to you in writing.`)
      + (t.proof.length ? p(`Enclosed: ${t.proof.map(u => esc(label(u))).join(", ")}.`) : "")
      + (t.reason !== "military" ? p("I ask that you make reasonable efforts to re-rent the unit. I am glad to help by allowing showings with notice and referring possible tenants.") : "")
      + p("Please arrange a move-out inspection with me, and return my security deposit with an itemized list of any deductions to my forwarding address below.") + sign(name);
  }
  function inspectionHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Request for a move-out inspection")
      + p(`I am moving out ${t.moveOutOn ? `on ${longDate(t.moveOutOn)}` : "[date]"}. Please schedule a walk-through inspection with me before then so I can fix anything you find.`)
      + p(`Please send the security deposit${t.deposit ? ` (${money(t.deposit)})` : ""} and an itemized list of any deductions to my forwarding address.`) + sign(name);
  }
  function rerentHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Re-renting the unit")
      + p(`I moved out ${t.moveOutOn ? `on ${longDate(t.moveOutOn)}` : "[date]"}. Please tell me in writing what you have done to re-rent the unit: where and when it was listed, the asking rent, showings, and any applications.`)
      + p("Any rent from a new tenant should be credited against what I owe, and I should not be charged for time after the unit is re-rented. Please send an itemized statement.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.noticeBy && !t.noticeSentOn) out.push({ id: "lbk-notice", type: "deadline", kind: "lease-break", title: "Send the notice to end the lease", due: A.noticeBy, rule: `${t.noticeDays} days before moving out (lease or law)`, steps: ["Draft the notice from Breaking a lease, send it in a way you can prove, keep a copy."], servedOn: "", method: "", count: 1, done: false });
    if (t.moveOutOn && today <= t.moveOutOn) out.push({ id: "lbk-moveout", type: "deadline", kind: "lease-break", title: "Move out and return the keys", due: t.moveOutOn, rule: "Move-out date in your notice", steps: ["Dated photos and video, keys returned in writing, forwarding address."], servedOn: t.noticeSentOn, method: "", count: 1, done: false });
    if (t.moveOutOn && !t.rerentedOn && t.reason !== "military") out.push({ id: "lbk-rerent", type: "deadline", kind: "lease-break", title: "Ask whether the unit is re-rented", due: addDays(t.moveOutOn, 30), rule: "30 days after moving out", steps: ["Send the re-renting letter from Breaking a lease."], servedOn: t.moveOutOn, method: "", count: 1, done: false });
    return out;
  }

  return { REASONS, TAG, read, set, attachProof, scraEnd, analysis, warnings, noticeHtml, inspectionHtml, rerentHtml, deadlineEntries, money };
});
