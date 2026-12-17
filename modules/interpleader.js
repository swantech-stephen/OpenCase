// Interpleader (#698): when one person holds money or property that several people claim (insurance proceeds, a
// security deposit, an escrow), the holder can deposit it with the court and let the claimants sort it out
// (Fed. R. Civ. P. 22; 28 U.S.C. §§ 1335, 1397, 2361; Fed. R. Civ. P. 67 for the deposit; O.C.G.A. § 9-11-22).
// Records the fund, the claimants and each claim; checks statutory interpleader (two claimants from different states,
// $500 or more, deposit or bond); drafts the holder's complaint and motion to deposit and be discharged, or a
// claimant's answer claiming the fund. Pure logic shared with the tests; the window is open-interpleader.js.
//   caseData.interpleader = { role, fund, amount (cents), heldBy, claimants: [{ name, state, basis, amount }],
//                             deposited, depositedOn, discharged }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Interpleader = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = c => `$${(Math.abs(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => {
    if (typeof v === "number") return Math.max(0, Math.round(v));
    const m = /\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0;
  };

  const ROLES = { holder: "I hold the money or property", claimant: "I claim it" };
  const RULES = {
    US: { rule: "Fed. R. Civ. P. 22", deposit: "Fed. R. Civ. P. 67", statute: "28 U.S.C. § 1335" },
    GA: { rule: "O.C.G.A. § 9-11-22", deposit: "O.C.G.A. § 9-11-67", statute: "" }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;

  /** Read-only: never adds caseData.interpleader just by looking. */
  function state(caseData) {
    const v = caseData && caseData.interpleader && typeof caseData.interpleader === "object" ? caseData.interpleader : {};
    return { role: ROLES[v.role] ? v.role : "holder", fund: str(v.fund), amount: cents(v.amount), heldBy: str(v.heldBy),
      claimants: (Array.isArray(v.claimants) ? v.claimants : []).filter(c => c && str(c.name)).map(c => ({ name: str(c.name), state: str(c.state).toUpperCase().slice(0, 2), basis: str(c.basis), amount: cents(c.amount), me: !!c.me })),
      deposited: !!v.deposited, depositedOn: iso(v.depositedOn), discharged: !!v.discharged };
  }
  /** Numbers are cents; strings are dollars. */
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (ROLES[f.role]) v.role = f.role;
    if ("amount" in f) v.amount = cents(f.amount);
    for (const k of ["fund", "heldBy"]) if (k in f) v[k] = str(f[k]).slice(0, 400);
    for (const k of ["deposited", "discharged"]) if (k in f) v[k] = f[k] === true || f[k] === "true" || f[k] === "on";
    if ("depositedOn" in f) { v.depositedOn = iso(f.depositedOn); if (v.depositedOn) v.deposited = true; }
    caseData.interpleader = v;
    return v;
  }
  function addClaimant(caseData, c = {}) {
    if (!str(c.name)) return { error: "Give the claimant's name." };
    const v = set(caseData, {});
    const item = { name: str(c.name).slice(0, 200), state: str(c.state).toUpperCase().slice(0, 2), basis: str(c.basis).slice(0, 1000), amount: cents(c.amount), me: !!c.me };
    if (item.me) v.claimants.forEach(x => { x.me = false; });
    v.claimants.push(item);
    return { item };
  }
  function removeClaimant(caseData, i) {
    const v = set(caseData, {});
    v.claimants.splice(Number(i), 1);
    return v;
  }

  /** Federal statutory interpleader (28 U.S.C. § 1335): $500+, two or more adverse claimants of different citizenship. */
  function statutory(caseData) {
    const v = state(caseData), states = new Set(v.claimants.map(c => c.state).filter(Boolean));
    const reasons = [];
    if (v.amount < 50000) reasons.push("the fund is under $500");
    if (v.claimants.length < 2) reasons.push("fewer than two claimants are listed");
    else if (states.size < 2) reasons.push("the claimants listed aren't from different states");
    return { ok: !reasons.length, reasons };
  }
  const overclaimed = caseData => { const v = state(caseData), sum = v.claimants.reduce((a, c) => a + c.amount, 0); return v.amount && sum > v.amount ? sum : 0; };

  function warnings(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), r = law(l), out = [], fed = str(l).toUpperCase() !== "GA";
    if (!v.fund) out.push("Describe the money or property and who holds it now.");
    if (v.claimants.length < 2) out.push("Interpleader needs at least two people with competing claims to the same fund. List each claimant and what they claim.");
    const over = overclaimed(caseData);
    if (over) out.push(`The claims add up to ${money(over)}, more than the ${money(v.amount)} fund. That's the kind of conflict interpleader exists for.`);
    if (v.role === "holder") {
      if (fed) {
        const s = statutory(caseData);
        out.push(s.ok ? `This looks like it fits statutory interpleader (${r.statute}): the fund must be deposited with the court or a bond posted, and claimants can be served anywhere in the country (28 U.S.C. § 2361).`
          : `Statutory interpleader (${r.statute}) doesn't fit because ${s.reasons.join(" and ")}. Rule interpleader (${r.rule}) still works if the court has its own basis for jurisdiction, such as complete diversity and more than $75,000.`);
      }
      if (!v.deposited) out.push(`Ask leave to deposit the fund into the court's registry (${r.deposit}). Once it's deposited, ask to be discharged and dismissed so you're out of the fight.`);
      else if (!v.discharged) out.push("The fund is deposited. Ask the court to discharge you from liability, dismiss you, and bar the claimants from suing you over it.");
      out.push("A holder who claims none of the fund may ask for reasonable fees and costs from it; courts often allow this, but not always, and less for insurers whose business is handling claims.");
      out.push("Don't pay any claimant while the dispute is open; paying one can leave you owing the others.");
    } else {
      const me = v.claimants.find(c => c.me);
      if (!me) out.push("Mark which claimant is you, so your answer states your claim.");
      out.push("Answer the interpleader complaint by the deadline on your summons and state exactly what you claim and why, with documents: a beneficiary form, the lease, a will, receipts. Claims left out may be lost.");
      out.push("If the holder asks for fees from the fund, you can oppose it; fees reduce what's left for the claimants.");
    }
    out.push("Check your court's rules. This is information, not legal advice.");
    return out;
  }

  const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  function complaintHtml(caseData, { law: l = "US", holder = "Plaintiff" } = {}) {
    const v = state(caseData), r = law(l), s = statutory(caseData), fed = str(l).toUpperCase() !== "GA";
    const out = [p(`${esc(holder)} brings this action in interpleader under ${esc(r.rule)}${fed && s.ok ? ` and ${esc(r.statute)}` : ""}.`)];
    out.push(p(`1. ${esc(holder)} holds ${esc(v.fund || "[describe the fund or property]")}${v.amount ? ` in the amount of ${money(v.amount)}` : ""} (the "Fund").`));
    v.claimants.forEach((c, i) => out.push(p(`${i + 2}. Defendant ${esc(c.name)}${c.state ? `, a citizen of ${esc(c.state)},` : ""} claims ${c.amount ? `${money(c.amount)} of ` : ""}the Fund${c.basis ? ` on the basis that ${esc(c.basis)}` : ""}.`)));
    const n = v.claimants.length + 2;
    out.push(p(`${n}. The claims are adverse to one another, and ${esc(holder)} cannot determine to whom the Fund belongs without risk of multiple liability. ${esc(holder)} claims no interest in the Fund other than its costs and fees.`));
    out.push(p(`${n + 1}. ${esc(holder)} ${v.deposited ? "has deposited" : "is ready to deposit"} the Fund into the registry of the Court.`));
    out.push(p(`WHEREFORE ${esc(holder)} asks the Court to (a) accept the Fund into its registry; (b) require the Defendants to interplead and settle their claims among themselves; (c) discharge ${esc(holder)} from all liability on the Fund and dismiss it from this action; (d) enjoin the Defendants from bringing any other action against ${esc(holder)} concerning the Fund; and (e) award ${esc(holder)} its reasonable costs and fees from the Fund.`));
    return out.join("");
  }
  function depositMotionHtml(caseData, { law: l = "US", holder = "Plaintiff" } = {}) {
    const v = state(caseData), r = law(l);
    return [p(`${esc(holder)} moves under ${esc(r.deposit)} for leave to deposit ${v.amount ? money(v.amount) : "the Fund"} into the registry of the Court, to be held in an interest-bearing account pending the Court's decision on the competing claims, and, upon the deposit, for an order discharging ${esc(holder)} from all liability on the Fund, dismissing it from this action, and enjoining the claimants from suing it over the Fund.`),
      p(`${esc(holder)} claims no interest in the Fund and has no stake in which claimant prevails.`)].join("");
  }
  function claimantAnswerHtml(caseData, { claimant = "Defendant" } = {}) {
    const v = state(caseData), me = v.claimants.find(c => c.me) || {};
    const others = v.claimants.filter(c => !c.me).map(c => esc(c.name));
    return [p(`${esc(me.name || claimant)} answers the complaint in interpleader and claims ${me.amount ? `${money(me.amount)} of ` : ""}the Fund${v.fund ? `, ${esc(v.fund)}` : ""}.`),
      p(`${esc(me.name || claimant)} is entitled to the Fund because ${esc(me.basis || "[state the basis of your claim]")}.`),
      p(others.length ? `The claims of ${others.join(", ")} are without merit and inferior to this claim.` : "Any competing claim is without merit and inferior to this claim."),
      p(`WHEREFORE ${esc(me.name || claimant)} asks the Court to award ${me.amount ? money(me.amount) : "the Fund"} to ${esc(me.name || claimant)}, with any interest earned on it in the registry, and to deny any request for fees from the Fund that is not reasonable.`)].join("");
  }

  return { ROLES, RULES, state, set, addClaimant, removeClaimant, statutory, warnings, complaintHtml, depositMotionHtml, claimantAnswerHtml };
});
