// Class action settlements (#901). A notice arrived about a class action settlement (a data breach, a product, bank
// fees) and the person has to choose before the deadlines: file a claim (stay in, get paid, give up the claims),
// opt out (keep the right to sue on your own, get nothing from the deal), object (stay in and tell the court why the
// deal is unfair), or do nothing. Kept as:
//
//   caseData.classSettlements = [{ id, name, court, caseNumber, website, claimId, covers, choice: claim|optout|object|none,
//     claimBy, optOutBy, objectBy, hearingOn, doneOn, proof, notes }]
//
// Pure logic with no DOM code, shared by the browser (window.ClassSettlements) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ClassSettlements = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  const CHOICE = {
    claim: { label: "File a claim", means: "You stay in the class and can be paid. You give up the right to sue separately over the same claims." },
    optout: { label: "Opt out", means: "You keep the right to sue on your own, but get nothing from this settlement. You can't also object." },
    object: { label: "Object", means: "You stay in and tell the court why the deal is unfair. You can still file a claim; you're bound if the court approves it." },
    none: { label: "Do nothing", means: "You stay in the class, give up the claims, and get nothing unless the deal pays people automatically." }
  };
  const DATES = ["claimBy", "optOutBy", "objectBy", "hearingOn", "doneOn"];
  const TEXT = ["name", "court", "caseNumber", "website", "claimId", "covers", "proof", "notes"];

  function clean(x) {
    const out = { id: str(x.id), choice: CHOICE[x.choice] ? x.choice : "" };
    TEXT.forEach(k => { out[k] = str(x[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(x[k])) ? str(x[k]) : ""; });
    return out;
  }
  const list = caseData => (Array.isArray(caseData && caseData.classSettlements) ? caseData.classSettlements : []).filter(x => x && typeof x === "object" && str(x.name)).map(clean);
  const save = (caseData, items) => { caseData.classSettlements = items; return items; };
  function check(f) {
    if ("choice" in f && str(f.choice) && !CHOICE[f.choice]) return `choice is one of: ${Object.keys(CHOICE).join(", ")}.`;
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    return "";
  }
  function add(caseData, f = {}) {
    if (!str(f.name)) return { error: "Give the settlement's name (the case name or what it's about)." };
    const bad = check(f); if (bad) return { error: bad };
    const items = list(caseData), x = clean({ ...f, id: id() });
    items.push(x); save(caseData, items);
    return { settlement: x };
  }
  function edit(caseData, sid, f = {}) {
    const items = list(caseData), i = items.findIndex(x => x.id === sid);
    if (i < 0) return { error: `No settlement ${sid}.` };
    const bad = check(f); if (bad) return { error: bad };
    if ("name" in f && !str(f.name)) return { error: "The settlement needs a name." };
    items[i] = clean({ ...items[i], ...f, id: sid }); save(caseData, items);
    return { settlement: items[i] };
  }
  function remove(caseData, sid) {
    const items = list(caseData), n = items.length, left = items.filter(x => x.id !== sid);
    if (left.length === n) return { error: `No settlement ${sid}.` };
    save(caseData, left);
    return { removed: sid };
  }

  /** The dates that matter for the choice made (all of them until a choice is made). */
  function due(x) {
    const out = [];
    const want = k => !x.choice || x.choice === "none" || (k === "claimBy" && x.choice === "claim") || (k === "optOutBy" && x.choice === "optout") || (k === "objectBy" && x.choice === "object") || (k === "claimBy" && x.choice === "object");
    if (x.claimBy && want("claimBy") && !(x.choice === "claim" && x.doneOn)) out.push({ key: "claim", date: x.claimBy, title: "File a claim" });
    if (x.optOutBy && want("optOutBy") && !(x.choice === "optout" && x.doneOn)) out.push({ key: "optout", date: x.optOutBy, title: "Opt out" });
    if (x.objectBy && want("objectBy") && !(x.choice === "object" && x.doneOn)) out.push({ key: "object", date: x.objectBy, title: "Object" });
    if (x.hearingOn && x.choice !== "optout") out.push({ key: "hearing", date: x.hearingOn, title: "Final approval hearing" });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  function status(x, { today = todayIso() } = {}) {
    const next = due(x).find(d => d.date >= today);
    if (x.doneOn && x.choice && x.choice !== "none") return { text: `${CHOICE[x.choice].label}: done ${x.doneOn}.${next ? ` Next: ${next.title.toLowerCase()} ${next.date}.` : ""}`, next };
    if (!next) return { text: due(x).length ? "All deadlines have passed." : "Add the deadlines from the notice.", next: null };
    return { text: `${next.title} by ${next.date}.`, next };
  }

  function warnings(x, { today = todayIso() } = {}) {
    const out = ["Check the notice is real: find the case on the court's docket or the official site named in the notice. Real settlements never charge a fee to file a claim."];
    if (!x.claimBy && !x.optOutBy && !x.objectBy) out.push("Add the claim, opt-out and objection deadlines from the notice.");
    if (x.choice === "claim" && !x.proof) out.push("Note what proof the claim tier needs (receipts, account statements, time spent) and keep copies with the case.");
    if (x.choice === "optout") out.push("An opt-out usually must be signed and mailed, with your name, address and a clear statement that you want to be excluded. Keep proof of mailing.");
    if (x.choice === "object") out.push("An objection usually must give the case name and number, your proof you're in the class, the reasons, and whether you'll speak at the hearing. Follow the notice's instructions exactly.");
    const missed = due(x).filter(d => d.key !== "hearing" && d.date < today);
    if (missed.length) out.push(`Passed: ${missed.map(d => `${d.title.toLowerCase()} (${d.date})`).join(", ")}.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const caption = x => `<p style="text-align:center;"><strong>${esc(x.court) || "[COURT]"}</strong></p><p style="text-align:center;">${esc(x.name) || "[Case name]"}<br>Case No. ${esc(x.caseNumber) || "[number]"}</p>`;
  const sig = (name, address) => p(`____________________________<br>${esc(name) || "[Your name]"}<br>${esc(address) || "[Address]"}<br>[Email or phone]<br>Date: ________________`);

  /** Request for exclusion (opt-out) */
  function optOutHtml(x, { name = "", address = "" } = {}) {
    return caption(x) + p("<strong>REQUEST FOR EXCLUSION</strong>")
      + p(`I, ${esc(name) || "[your name]"}, ask to be excluded from the settlement class in ${esc(x.name) || "[case name]"}${x.caseNumber ? `, Case No. ${esc(x.caseNumber)}` : ""}. I do not want to be part of this settlement.`)
      + (x.claimId ? p(`Claim or notice ID: ${esc(x.claimId)}.`) : "")
      + p(`This request is sent on or before the opt-out deadline${x.optOutBy ? ` of ${longDate(x.optOutBy)}` : ""}.`)
      + sig(name, address);
  }
  /** Objection to the settlement */
  function objectionHtml(x, { name = "", address = "", reasons = "", speak = false } = {}) {
    return caption(x) + p("<strong>OBJECTION TO PROPOSED SETTLEMENT</strong>")
      + p(`I, ${esc(name) || "[your name]"}, am a member of the settlement class${x.claimId ? ` (claim or notice ID ${esc(x.claimId)})` : ""} and object to the proposed settlement.`)
      + p(`I am a class member because: ${esc(x.covers) || "[how you fit the class definition]"}.`)
      + p(`My reasons: ${esc(reasons) || "[for example, the payment is too small for the harm, the claim process is too hard, or the attorney fees are too large compared with what the class gets]"}`)
      + p(speak ? `I intend to appear at the final approval hearing${x.hearingOn ? ` on ${longDate(x.hearingOn)}` : ""}.` : "I do not intend to appear at the final approval hearing.")
      + sig(name, address);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    list(caseData).forEach(x => due(x).forEach(d => {
      if (d.date < today) return;
      out.push({ id: `cls-${x.id}-${d.key}`, type: d.key === "hearing" ? "hearing" : "filing", kind: "class-settlement", title: `${d.title}: ${x.name}`, due: d.date,
        rule: "Settlement notice", steps: [d.key === "hearing" ? "Attend only if you objected and said you'd speak." : (CHOICE[d.key] || CHOICE.claim).means], servedOn: "", method: "", count: 1, done: false });
    }));
    return out;
  }

  return { CHOICE, list, add, edit, remove, due, status, warnings, optOutHtml, objectionHtml, deadlineEntries };
});
