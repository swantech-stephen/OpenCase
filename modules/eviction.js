// Eviction defense (#697): a tenant served with an eviction (in Georgia a "dispossessory") case has days, not weeks, to
// answer. Records when and how the papers were served, why the landlord says they're evicting, the defenses that may
// apply, the hearing and the judgment; puts the answer and appeal deadlines on Deadlines; drafts a written answer.
// Georgia: answer within 7 days of service (O.C.G.A. § 44-7-51), tender of rent for nonpayment (§ 44-7-52), appeal
// within 7 days of judgment with rent paid into the court (§ 44-7-56). Elsewhere it says to check the state's law.
// Pure logic shared with the tests; the window is open-eviction.js.
//   caseData.eviction = { servedOn, served, reason, rentClaimed (cents), defenses: [keys], facts, answeredOn,
//                         hearingOn, judgmentOn, judgmentFor, appealedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Eviction = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const money = c => `$${(Math.abs(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => {
    if (typeof v === "number") return Math.max(0, Math.round(v));
    const m = /\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0;
  };
  const clerk = () => (typeof module === "object" && module.exports ? require("./clerk-dates") : self.ClerkDates);
  const roll = d => { const c = clerk(); return c && c.rollToCourtDay ? c.rollToCourtDay(d).date : d; };

  const RULES = {
    GA: { answerDays: 7, answer: "O.C.G.A. § 44-7-51", tender: "O.C.G.A. § 44-7-52", appealDays: 7, appeal: "O.C.G.A. § 44-7-56",
      demand: "O.C.G.A. § 44-7-50", writ: "O.C.G.A. § 44-7-55", retaliation: "O.C.G.A. § 44-7-24", repairs: "O.C.G.A. § 44-7-13", court: "magistrate court" }
  };
  const law = l => RULES[str(l).toUpperCase()] || null;
  const SERVED = { personal: "Handed to me or someone living here", tacked: "Posted on the door (and mailed)", unknown: "I'm not sure / I never got them" };
  const REASONS = { rent: "Unpaid rent", holdover: "Lease ended and they want me out", violation: "They say I broke the lease", other: "Other or not stated" };
  const DEFENSES = {
    noDemand: { label: "They never demanded possession before filing", text: "Plaintiff did not demand possession of the premises before filing this action" },
    service: { label: "I wasn't properly served", text: "Defendant was not properly served with the summons and affidavit" },
    paid: { label: "The rent is paid, or less is owed than they claim", text: "The rent claimed has been paid, in whole or in part, and the amount claimed is not owed" },
    refused: { label: "They refused rent I offered", text: "Defendant offered the rent when due and Plaintiff refused it" },
    tender: { label: "I'm offering all rent, late fees and costs now", text: "Defendant tenders all rent owed, together with any late fees and court costs, as the law allows" },
    accepted: { label: "They took rent after telling me to leave", text: "Plaintiff accepted rent after the alleged default, waiving the right to evict for it" },
    repairs: { label: "They didn't make repairs (I may owe less)", text: "Plaintiff failed to keep the premises in repair after notice, and the rent claimed should be reduced or offset by the resulting damages" },
    retaliation: { label: "It's payback for a complaint or repair request", text: "This action was filed in retaliation for Defendant's good-faith complaint about the condition of the premises or request for repairs" },
    discrimination: { label: "It's discrimination (race, disability, children, etc.)", text: "This action is brought for a discriminatory reason prohibited by the Fair Housing Act, 42 U.S.C. § 3604" },
    notice: { label: "Federally backed property: no 30-day notice", text: "The premises are a covered dwelling and Plaintiff did not give the 30-day notice to vacate required by 15 U.S.C. § 9058(c)" },
    other: { label: "Something else", text: "" }
  };
  const TEXT = ["facts", "otherDefense"];

  /** Read-only: never adds caseData.eviction just by looking. */
  function state(caseData) {
    const v = caseData && caseData.eviction && typeof caseData.eviction === "object" ? caseData.eviction : {};
    return { served: SERVED[v.served] ? v.served : "personal", reason: REASONS[v.reason] ? v.reason : "rent", rentClaimed: cents(v.rentClaimed),
      defenses: Array.isArray(v.defenses) ? v.defenses.filter(d => DEFENSES[d]) : [], judgmentFor: ["", "landlord", "tenant"].includes(v.judgmentFor || "") ? v.judgmentFor || "" : "",
      servedOn: iso(v.servedOn), answeredOn: iso(v.answeredOn), hearingOn: iso(v.hearingOn), judgmentOn: iso(v.judgmentOn), appealedOn: iso(v.appealedOn),
      facts: str(v.facts), otherDefense: str(v.otherDefense) };
  }
  /** Numbers are cents; strings are dollars ("$1,250"). `defenses` replaces the list; addDefense/removeDefense change one. */
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (SERVED[f.served]) v.served = f.served;
    if (REASONS[f.reason]) v.reason = f.reason;
    if ("rentClaimed" in f) v.rentClaimed = cents(f.rentClaimed);
    if ("judgmentFor" in f) v.judgmentFor = ["landlord", "tenant"].includes(f.judgmentFor) ? f.judgmentFor : "";
    for (const k of ["servedOn", "answeredOn", "hearingOn", "judgmentOn", "appealedOn"]) if (k in f) v[k] = iso(f[k]);
    for (const k of TEXT) if (k in f) v[k] = str(f[k]).slice(0, 4000);
    if (Array.isArray(f.defenses)) v.defenses = [...new Set(f.defenses.filter(d => DEFENSES[d]))];
    if (DEFENSES[f.addDefense] && !v.defenses.includes(f.addDefense)) v.defenses.push(f.addDefense);
    if (f.removeDefense) v.defenses = v.defenses.filter(d => d !== f.removeDefense);
    caseData.eviction = v;
    return v;
  }

  function answerDue(caseData, { law: l = "GA" } = {}) {
    const v = state(caseData), r = law(l);
    return r && v.servedOn ? roll(addDays(v.servedOn, r.answerDays)) : "";
  }
  function appealDue(caseData, { law: l = "GA" } = {}) {
    const v = state(caseData), r = law(l);
    return r && v.judgmentOn && v.judgmentFor === "landlord" ? roll(addDays(v.judgmentOn, r.appealDays)) : "";
  }

  function warnings(caseData, { law: l = "GA", today = todayIso() } = {}) {
    const v = state(caseData), r = law(l), out = [];
    if (!r) out.push("Eviction deadlines are set by your state's law and are short, often 5 to 14 days. Check the summons and your court's website today.");
    if (!v.servedOn) out.push("Enter the date you got the papers. The time to answer runs from then.");
    const due = answerDue(caseData, { law: l });
    if (due && !v.answeredOn) {
      if (due < today) out.push(`The ${r.answerDays}-day answer deadline (${due}, ${r.answer}) has passed. Contact the clerk right away: some courts still let you answer before the case is decided, and a missed answer can mean a default judgment and a writ of possession.`);
      else out.push(`Answer by ${due} (${r.answer}). You can file it with the ${r.court} clerk in writing; many courts have a fill-in answer form, and some take an oral answer at the counter.`);
    }
    if (r && v.reason === "rent" && !v.answeredOn) out.push(`For unpaid rent, Georgia lets a tenant stop the case by paying all rent owed plus fees and court costs within the answer period (${r.tender}). This can be used once in 12 months.`);
    if (r && v.defenses.includes("noDemand")) out.push(`A landlord must demand possession before filing (${r.demand}). Keep any notice you got, or note that you never got one.`);
    if (r && v.defenses.includes("retaliation")) out.push(`Retaliation is covered by ${r.retaliation}; bring proof of your complaint or repair request and its date.`);
    if (r && v.defenses.includes("repairs")) out.push(`A landlord's duty to repair is in ${r.repairs}. Bring photos, repair requests and receipts.`);
    if (v.defenses.includes("notice")) out.push("The federal 30-day notice applies only to certain federally backed or subsidized properties, and courts differ on when it applies. Check whether your property is covered.");
    if (v.served === "unknown") out.push("If you never got the papers but learned of the case, act now anyway: going to the hearing and raising improper service is safer than waiting.");
    if (v.hearingOn && v.hearingOn >= today) out.push(`Hearing on ${v.hearingOn}. Bring your lease, rent receipts or bank records, texts and letters with the landlord, photos, and three copies of each.`);
    const ad = appealDue(caseData, { law: l });
    if (ad && !v.appealedOn) {
      out.push(ad < today ? `The appeal deadline (${ad}) has passed.` : `To appeal, file within ${r.appealDays} days of the judgment, by ${ad} (${r.appeal}). You must pay rent into the court as it comes due while the appeal is pending, or you can be removed.`);
      out.push(`After judgment, the landlord can ask for a writ of possession (${r.writ}). Only a sheriff or marshal can remove you; a landlord can't change the locks or shut off utilities.`);
    }
    out.push("Find free help: legal aid, a tenant hotline, or your court's self-help center. This is information, not legal advice.");
    return out;
  }

  function answerHtml(caseData, { law: l = "GA", tenant = "Defendant", landlord = "Plaintiff" } = {}) {
    const v = state(caseData), r = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const out = [p(`${esc(tenant)} answers the dispossessory${r ? ` affidavit under ${esc(r.answer)}` : " complaint"} and denies that ${esc(landlord)} is entitled to possession of the premises${v.rentClaimed ? ` or to the ${money(v.rentClaimed)} claimed` : ""}.`)];
    const list = v.defenses.map(d => (d === "other" ? v.otherDefense : DEFENSES[d].text)).filter(Boolean);
    list.forEach((t, i) => out.push(p(`${i === 0 ? "Defenses. " : ""}${i + 1}. ${esc(t)}.`)));
    if (!list.length) out.push(p("Defenses. 1. [State why you should not be evicted or why the amount claimed is wrong.]"));
    if (v.facts) out.push(p(`Facts. ${esc(v.facts)}`));
    out.push(p(`${esc(tenant)} asks the Court to deny the request for possession and money, to set this case for a hearing, and to grant any other relief that is just.`));
    return out.join("");
  }

  /** Answer and appeal deadlines for Deadlines (deadline-rules.js). Georgia only; elsewhere the window warns instead. */
  function deadlineEntries(caseData, { law: l = "GA" } = {}) {
    const v = caseData && caseData.eviction;
    if (!v || typeof v !== "object" || !law(l)) return [];
    const s = state(caseData), r = law(l), out = [];
    const due = answerDue(caseData, { law: l });
    if (due) out.push({ id: "eviction-answer", type: "answer", kind: "answer", title: "Answer the eviction (dispossessory) case", due, rule: r.answer,
      steps: ["File a written answer with the clerk, or use the court's form.", s.reason === "rent" ? `To end a nonpayment case, tender all rent, fees and costs (${r.tender}).` : "List every defense; ones left out may be lost."],
      servedOn: s.servedOn, method: "", count: 1, done: !!s.answeredOn });
    const ad = appealDue(caseData, { law: l });
    if (ad) out.push({ id: "eviction-appeal", type: "appeal", kind: "appeal", title: "Appeal the eviction judgment", due: ad, rule: r.appeal,
      steps: ["File the notice of appeal with the clerk.", "Pay rent into the court registry as it comes due."], servedOn: s.judgmentOn, method: "", count: 1, done: !!s.appealedOn });
    return out;
  }

  return { RULES, SERVED, REASONS, DEFENSES, state, set, answerDue, appealDue, warnings, answerHtml, deadlineEntries };
});
