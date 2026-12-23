// Satisfaction of judgment (#767). Once a money judgment is paid (in full, or by an agreed payoff), the person who
// was paid files a satisfaction so the court record shows it, and every place the judgment was recorded (a lien in
// the property records, a writ or fi. fa. on an execution docket, an abstract) gets cancelled. The person who paid
// asks for that in writing if it doesn't happen. A partial satisfaction records part payment. In federal court a
// satisfied judgment can also be the ground for relief under Fed. R. Civ. P. 60(b)(5). Kept as:
//
//   caseData.satisfaction = { side: "creditor"|"debtor", payoff (cents, an agreed amount; 0 = the balance),
//                             paidOn, demandOn, filedOn, records: [{ id: "R1", where, kind, recordedOn, cancelledOn }] }
//
// The balance comes from Collect a judgment (judgment-collection.js). Pure logic shared with the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Satisfaction = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const JC = () => (isNode ? require("./judgment-collection") : self.JudgmentCollection);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

  const SIDES = { creditor: "I was paid", debtor: "I paid" };
  const RECORD_KINDS = { lien: "Judgment lien in the property records", writ: "Writ of execution or fi. fa. on the execution docket", abstract: "Abstract or certified copy recorded", garnish: "Garnishment still open", other: "Somewhere else" };
  const WAIT = 30;

  function state(caseData) {
    const s = caseData.satisfaction && typeof caseData.satisfaction === "object" && !Array.isArray(caseData.satisfaction) ? caseData.satisfaction : {};
    if (!SIDES[s.side]) s.side = "creditor";
    if (!Array.isArray(s.records)) s.records = [];
    caseData.satisfaction = s;
    return s;
  }

  function set(caseData, fields = {}) {
    const s = state(caseData);
    for (const k of ["paidOn", "demandOn", "filedOn"]) if (k in fields) { const d = str(fields[k]); if (d && !ISO.test(d)) return { error: "Dates are YYYY-MM-DD." }; s[k] = d; }
    if ("side" in fields && SIDES[fields.side]) s.side = fields.side;
    if ("payoff" in fields) s.payoff = JC().cents(fields.payoff);
    return { satisfaction: s };
  }

  function addRecord(caseData, { where, kind = "lien", recordedOn = "" } = {}) {
    const s = state(caseData);
    if (!str(where)) return { error: "Say where it was recorded (the county, court or docket)." };
    if (str(recordedOn) && !ISO.test(str(recordedOn))) return { error: "Dates are YYYY-MM-DD." };
    const n = s.records.reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const r = { id: `R${n}`, where: str(where).slice(0, 300), kind: RECORD_KINDS[kind] ? kind : "other", recordedOn: str(recordedOn), cancelledOn: "" };
    s.records.push(r);
    return { record: r };
  }
  function editRecord(caseData, id, fields = {}) {
    const r = state(caseData).records.find(x => x.id === id);
    if (!r) return { error: `No record ${id}.` };
    if ("where" in fields) r.where = str(fields.where).slice(0, 300);
    if ("kind" in fields && RECORD_KINDS[fields.kind]) r.kind = fields.kind;
    for (const k of ["recordedOn", "cancelledOn"]) if (k in fields) { const d = str(fields[k]); if (d && !ISO.test(d)) return { error: "Dates are YYYY-MM-DD." }; r[k] = d; }
    return { record: r };
  }
  function removeRecord(caseData, id) { const s = state(caseData); s.records = s.records.filter(r => r.id !== id); return { satisfaction: s }; }

  /** What's owed and whether it's paid: { judgment, balance, paid, payoff, paidInFull, partial } (amounts in cents) */
  function standing(caseData, { today = todayIso() } = {}) {
    const s = state(caseData), j = JC().state(caseData), b = JC().balance(caseData, { today });
    const judgment = (Number(j.amount) || 0) + (Number(j.costs) || 0);
    const payoff = Number(s.payoff) || 0;
    const paidInFull = !!judgment && (b.balance <= 0 || (payoff > 0 && b.paid >= payoff) || !!s.paidOn);
    return { judgment, balance: Math.max(0, b.balance), paid: b.paid, payoff, paidInFull, partial: !paidInFull && b.paid > 0, against: j.against || "", enteredOn: j.enteredOn || "" };
  }

  /** The steps left to clear the record: [{ id, text, done }] */
  function checklist(caseData, opts = {}) {
    const s = state(caseData), st = standing(caseData, opts);
    const items = [
      { id: "paid", text: s.payoff ? `Paid the agreed payoff of ${JC().money(s.payoff)}` : "Paid in full, with interest and costs", done: st.paidInFull },
      s.side === "debtor" ? { id: "demand", text: "Asked them in writing to file a satisfaction", done: !!s.demandOn || !!s.filedOn } : null,
      { id: "filed", text: "Satisfaction of judgment filed with the court", done: !!s.filedOn },
      ...s.records.map(r => ({ id: r.id, text: `Cancelled: ${RECORD_KINDS[r.kind]} (${r.where})`, done: !!r.cancelledOn }))
    ].filter(Boolean);
    return { items, done: items.filter(i => i.done).length, total: items.length };
  }

  function warnings(caseData, { today = todayIso(), law = "US" } = {}) {
    const s = state(caseData), st = standing(caseData, { today }), out = [];
    if (!st.judgment) out.push("Enter the judgment amount in Collect a judgment first, so the balance can be checked.");
    if (st.judgment && !st.paidInFull && st.paid > 0) out.push(`${JC().money(st.paid)} has been paid and ${JC().money(st.balance)} is left. A partial satisfaction can record what's been paid so far.`);
    if (st.paidInFull && !s.filedOn) {
      if (s.side === "creditor") out.push("It's paid, so file a satisfaction of judgment and cancel every place it was recorded. Many states set a short time to do this after payment or a written demand, and some allow damages if you don't; check yours.");
      else if (!s.demandOn) out.push("It's paid. Ask them in writing to file a satisfaction and to cancel any lien or writ; keep proof of every payment.");
      else if (daysBetween(s.demandOn, today) > WAIT) out.push(`You asked on ${s.demandOn} and nothing has been filed. Many states let the person who paid ask the court to enter satisfaction, and some allow damages for the delay${String(law).toUpperCase() === "US" ? "; in federal court, a satisfied judgment is a ground for relief under Fed. R. Civ. P. 60(b)(5)" : ""}. Check your court's rules.`);
    }
    if (s.filedOn && s.records.some(r => !r.cancelledOn)) out.push("The satisfaction is filed, but some recorded copies aren't marked cancelled yet. Each county or docket may need its own filing and fee.");
    if (st.paidInFull && !s.records.length) out.push("List where the judgment was recorded (property records, execution docket, any open garnishment) so each one gets cleared.");
    out.push("This is information, not legal advice.");
    return out;
  }

  /** The body of a satisfaction (full or partial) for the person who was paid to sign */
  function satisfactionHtml(caseData, { creditor = "Plaintiff", partial = false, today = todayIso() } = {}) {
    const s = state(caseData), st = standing(caseData, { today }), money = JC().money, P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    const judgmentLine = `the judgment entered${st.enteredOn ? ` on ${esc(st.enteredOn)}` : ""} in this action against ${esc(st.against || "[judgment debtor]")} in the amount of ${money(st.judgment)}`;
    const records = s.records.filter(r => !r.cancelledOn);
    return [
      partial
        ? P(`${esc(creditor)}, the judgment creditor, acknowledges receipt of ${money(st.paid)} in partial satisfaction of ${judgmentLine}. This is a partial satisfaction only; the balance remains due.`)
        : P(`${esc(creditor)}, the judgment creditor, acknowledges ${s.payoff ? `payment of ${money(s.payoff)}, the amount agreed in full settlement of` : "full payment of"} ${judgmentLine}, with interest and costs${s.paidOn ? `, as of ${esc(s.paidOn)}` : ""}. The judgment is fully satisfied.`),
      partial ? "" : P(`The Clerk is authorized and directed to enter satisfaction of the judgment on the record${records.length ? ", and the following are to be cancelled:" : "."}`),
      !partial && records.length ? `<ul>${records.map(r => `<li>${esc(RECORD_KINDS[r.kind])}: ${esc(r.where)}${r.recordedOn ? `, recorded ${esc(r.recordedOn)}` : ""}</li>`).join("")}</ul>` : "",
      `<p style="margin-top: 24pt;">______________________________<br>${esc(creditor)}, judgment creditor<br>Date: ______________</p>`,
      `<p style="margin-top: 18pt;">Sworn to and subscribed before me this ____ day of ______________, 20___.<br><br>______________________________<br>Notary Public</p>`
    ].filter(Boolean).join("\n");
  }

  /** A letter from the person who paid asking for the satisfaction */
  function demandHtml(caseData, { sender = "", to = "", caseName = "", today = todayIso() } = {}) {
    const s = state(caseData), st = standing(caseData, { today }), money = JC().money;
    const records = s.records.filter(r => !r.cancelledOn);
    return `<p>${esc(today)}</p><p>${esc(to || "[Judgment creditor or their lawyer]")}</p><p>Re: ${esc(caseName)}: request for satisfaction of judgment</p>
      <p>The judgment entered${st.enteredOn ? ` on ${esc(st.enteredOn)}` : ""} in this case for ${money(st.judgment)} has been paid${s.payoff ? `, by the agreed payoff of ${money(s.payoff)}` : " in full, with interest and costs"}${s.paidOn ? `, as of ${esc(s.paidOn)}` : ""}. Payments total ${money(st.paid)}; proof of payment is enclosed.</p>
      <p>Please file a satisfaction of judgment with the court${records.length ? ` and cancel the following: ${records.map(r => `${esc(RECORD_KINDS[r.kind].toLowerCase())} (${esc(r.where)})`).join("; ")}` : " and cancel any lien, writ or garnishment based on it"}, and send me a copy of what you file.</p>
      <p>Sincerely,<br>${esc(sender)}</p>`;
  }

  return { SIDES, RECORD_KINDS, WAIT, state, set, addRecord, editRecord, removeRecord, standing, checklist, warnings, satisfactionHtml, demandHtml };
});
