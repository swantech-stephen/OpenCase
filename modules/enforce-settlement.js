// Enforce a settlement (#690): the other side agreed to settle and then backs out or doesn't pay. Records how the deal
// was made, what's owed and whether the case was dismissed; warns when the agreement is hard to prove or the court
// may no longer have the power to enforce it (Kokkonen v. Guardian Life Ins. Co., 511 U.S. 375 (1994)); drafts a
// demand letter and the motion to enforce. Pure logic shared with the tests; the window is open-enforce-settlement.js.
//   caseData.enforceSettlement = { how, agreedOn, amount (cents), paid (cents), dueOn, terms, breach, dismissed,
//                                  dismissedOn, demandSentOn, ask }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EnforceSettlement = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = cents => `$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => {
    if (typeof v === "number") return Math.max(0, Math.round(v));
    const m = /\d[\d,]*(?:\.\d{1,2})?/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : 0;
  };
  const longDate = d => (iso(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const HOW = {
    signed: "A written agreement both sides signed",
    emails: "An exchange of emails or letters accepting the terms",
    record: "Terms stated on the record in court or at mediation",
    oral: "A spoken agreement only"
  };
  const DISMISSED = {
    no: "No, the case is still open",
    retained: "Yes, and the order keeps the court's power to enforce the settlement",
    plain: "Yes, with no mention of enforcing the settlement"
  };
  const ASK = {
    judgment: "Enter judgment for the unpaid amount",
    perform: "Order them to do what they agreed (sign, deliver, dismiss)",
    reinstate: "Set the settlement aside and put the case back on track"
  };
  const TEXT = ["terms", "breach"];

  function state(caseData) {
    const v = caseData.enforceSettlement && typeof caseData.enforceSettlement === "object" ? caseData.enforceSettlement : (caseData.enforceSettlement = {});
    if (!HOW[v.how]) v.how = "signed";
    if (!DISMISSED[v.dismissed]) v.dismissed = "no";
    if (!ASK[v.ask]) v.ask = "judgment";
    v.amount = cents(v.amount); v.paid = cents(v.paid);
    return v;
  }
  /** Numbers are cents; strings are dollars ("$5,000"). */
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (HOW[f.how]) v.how = f.how;
    if (DISMISSED[f.dismissed]) v.dismissed = f.dismissed;
    if (ASK[f.ask]) v.ask = f.ask;
    for (const k of ["amount", "paid"]) if (k in f) v[k] = cents(f[k]);
    for (const k of ["agreedOn", "dueOn", "dismissedOn", "demandSentOn"]) if (k in f) v[k] = iso(f[k]);
    for (const k of TEXT) if (k in f) v[k] = str(f[k]).slice(0, 4000);
    return v;
  }
  /** Copies terms from Settlement agreement (caseData.settlement.agreement), without overwriting what's filled. */
  function fromAgreement(caseData) {
    const v = state(caseData), a = caseData.settlement && caseData.settlement.agreement;
    if (!a || typeof a !== "object") return v;
    if (!v.amount && a.amount) v.amount = cents(a.amount);
    if (!v.dueOn && iso(a.payBy)) v.dueOn = a.payBy;
    if (!v.terms) v.terms = [a.amount ? `${a.payer || "The payer"} pays ${money(a.amount)}${a.payBy ? ` by ${longDate(a.payBy)}` : ""}` : "", a.prejudice ? `the case is dismissed ${a.prejudice} prejudice` : "", a.other].filter(Boolean).join("; ");
    return v;
  }
  const unpaid = v => Math.max(0, v.amount - v.paid);

  function warnings(caseData, { today = todayIso() } = {}) {
    const v = state(caseData), out = [];
    if (v.how === "oral") out.push("A spoken agreement is hard to prove and many courts won't enforce it. Gather anything in writing that confirms the terms: texts, emails, a mediator's report.");
    if (!v.terms) out.push("Write out the terms the other side agreed to.");
    if (!v.breach) out.push("Say what they failed to do (didn't pay, paid part, won't sign, won't dismiss).");
    if (v.dueOn && v.dueOn >= today) out.push(`Payment isn't due until ${longDate(v.dueOn)}. A motion before then is premature.`);
    if (v.dismissed === "plain") out.push("The case was dismissed without the court keeping the power to enforce the settlement. A federal court usually can't enforce it now (Kokkonen v. Guardian Life, 511 U.S. 375 (1994)); you may need to sue on the agreement as a contract, or first ask to reopen the dismissal.");
    if (!v.demandSentOn) out.push("Send a written demand first. It gives them a last chance and shows the court you tried.");
    if (v.ask === "judgment" && !unpaid(v)) out.push("Enter the amount agreed and what was paid, so the motion can state what's owed.");
    return out;
  }

  function demandHtml(caseData, { from = "", to = "", today = todayIso(), cureDays = 10 } = {}) {
    const v = state(caseData), p = t => `<p style="margin: 0 0 12px;">${t}</p>`;
    return [
      p(longDate(today)), p(`To: ${esc(to) || "[the other side]"}`),
      p("Re: Settlement agreement" + (v.agreedOn ? ` of ${longDate(v.agreedOn)}` : "")),
      p(`We agreed to settle this case${v.agreedOn ? ` on ${longDate(v.agreedOn)}` : ""}. The terms were: ${esc(v.terms) || "[terms]"}.`),
      p(`${esc(v.breach) || "[What was not done]"}${unpaid(v) ? ` ${money(unpaid(v))} remains unpaid.` : ""}`),
      p(`Please do what the agreement requires within ${cureDays} days of this letter. If you don't, I will ask the court to enforce the settlement and may ask for the costs of doing so.`),
      p(`${esc(from) || "[Your name]"}`)
    ].join("");
  }

  function motionHtml(caseData, { movant = "Plaintiff" } = {}) {
    const v = state(caseData), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const howSaid = { signed: "in a written agreement signed by both parties", emails: "in an exchange of written communications accepting the same terms", record: "on the record", oral: "orally" }[v.how];
    const out = [p(`${esc(movant)} moves the Court to enforce the parties' settlement agreement.`)];
    out.push(p(`<strong>The agreement.</strong> ${v.agreedOn ? `On ${longDate(v.agreedOn)}, the` : "The"} parties agreed ${howSaid} to settle this action on these terms: ${esc(v.terms) || "[terms]"}. A copy is attached as Exhibit A.`));
    out.push(p(`<strong>The breach.</strong> ${esc(v.breach) || "[what was not done]"}${unpaid(v) ? ` Of the ${money(v.amount)} agreed, ${money(v.paid)} has been paid and ${money(unpaid(v))} remains due${v.dueOn ? ` since ${longDate(v.dueOn)}` : ""}.` : ""}${v.demandSentOn ? ` ${esc(movant)} sent a written demand on ${longDate(v.demandSentOn)} without result.` : ""}`));
    out.push(p(`<strong>The Court's authority.</strong> ${v.dismissed === "retained" ? "The order of dismissal retained jurisdiction to enforce the settlement." : v.dismissed === "plain" ? "Although the action was dismissed, the Court may reopen the dismissal and enforce the agreement on which it rested." : "This action remains pending, and a trial court has the inherent power to enforce a settlement of a case before it."} A settlement agreement is a contract, enforceable on its terms.`));
    const asks = { judgment: `enter judgment against the breaching party for ${unpaid(v) ? money(unpaid(v)) : "the unpaid amount"}`, perform: "order the breaching party to perform the agreement by a date the Court sets", reinstate: "set the settlement aside and restore this action to the active docket" };
    out.push(p(`${esc(movant)} asks the Court to ${asks[v.ask]}, and to award the costs of this motion.`));
    return out.join("");
  }

  return { HOW, DISMISSED, ASK, state, set, fromAgreement, unpaid, warnings, demandHtml, motionHtml, money };
});
