// Shared module: Counsel (#632). People move between representing themselves and having a lawyer. This keeps who
// represented each side when, drafts the notice (appearance, substitution, withdrawal), and once it's filed updates
// the filer, signature block and service list, so certificates of service and letters go to the right person.
//   caseData.counselHistory = [{ id, side: "ours" | "theirs", kind, proSe, name, bar, firm, address, phone, email,
//                                effective, status: "drafted" | "filed", draftId, prior }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Counsel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KINDS = { appearance: "Notice of appearance", substitution: "Substitution of counsel", withdrawal: "Notice of withdrawal" };
  const RULES = {
    GA: { appearance: "Uniform Superior Court Rule 4.2", withdrawal: "Uniform Superior Court Rule 4.3", substitution: "Uniform Superior Court Rule 4.4" },
    US: { appearance: "", withdrawal: "", substitution: "" }
  };
  const rulesFor = id => RULES[str(id).toUpperCase()] || RULES.US;
  const FIELDS = ["name", "bar", "firm", "address", "phone", "email"];

  const list = caseData => {
    if (!Array.isArray(caseData.counselHistory)) caseData.counselHistory = [];
    return caseData.counselHistory;
  };
  const nextId = caseData => `cn${list(caseData).reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1}`;

  /** Who represents a side now: from the last filed entry, else from the case's details */
  function current(caseData, side) {
    const filed = list(caseData).filter(e => e.side === side && e.status === "filed");
    if (filed.length) return filed[filed.length - 1];
    const info = caseData.caseInfo || {};
    if (side === "ours") {
      const proSe = info.filingParty === "SELF" || !str(info.counselName).trim();
      return { side, proSe, name: proSe ? "" : str(info.counselName), bar: str(info.counselBarNumber), firm: str(info.counselFirm),
        address: str(info.filerAddress), phone: str(info.filerPhone), email: str(info.filerEmail), fromCase: true };
    }
    const m = /^(.*?),?\s*(?:Esq\.?)?,?\s*Counsel for/i.exec(str(info.serveOnName));
    return { side, proSe: !m, name: m ? m[1].replace(/,\s*Esq\.?$/i, "").trim() : "", address: str(info.serveOnAddress), fromCase: true };
  }

  /** Who represented a side on a date (YYYY-MM-DD): the last filed entry effective by then, else null */
  function on(caseData, side, date) {
    const d = str(date);
    const hits = list(caseData).filter(e => e.side === side && e.status === "filed" && (!e.effective || e.effective <= d));
    return hits.length ? hits[hits.length - 1] : null;
  }

  function clean(entry) {
    const e = { side: entry.side === "theirs" ? "theirs" : "ours", kind: KINDS[entry.kind] ? entry.kind : "appearance", proSe: !!entry.proSe, effective: /^\d{4}-\d{2}-\d{2}$/.test(str(entry.effective)) ? entry.effective : "" };
    FIELDS.forEach(f => { e[f] = str(entry[f]).trim(); });
    // Withdrawal with no one new means the party represents themselves
    if (e.kind === "withdrawal" && !e.name) e.proSe = true;
    if (e.proSe) { e.bar = ""; e.firm = ""; }
    return e;
  }

  /** Records a change (status "drafted" for ours until filed; theirs are filed when recorded). Returns the entry. */
  function record(caseData, entry, { status, draftId = "" } = {}) {
    const e = { id: nextId(caseData), ...clean(entry) };
    const prior = current(caseData, e.side);
    e.prior = prior && !prior.proSe ? [prior.name, prior.firm].filter(Boolean).join(", ") : "";
    e.status = status || (e.side === "theirs" ? "filed" : "drafted");
    e.draftId = str(draftId);
    list(caseData).push(e);
    if (e.status === "filed") apply(caseData, e);
    return e;
  }

  /** Marks a drafted notice filed and updates the case */
  function markFiled(caseData, id, { date = "" } = {}) {
    const e = list(caseData).find(x => x.id === id);
    if (!e) return null;
    e.status = "filed";
    if (!e.effective && date) e.effective = date;
    apply(caseData, e);
    return e;
  }

  function remove(caseData, id) {
    caseData.counselHistory = list(caseData).filter(e => e.id !== id);
  }

  const lines = (...xs) => xs.map(str).filter(x => x.trim()).join("\n");

  /** Puts a filed change into the case's details: our filer and signature block, or their service address */
  function apply(caseData, e) {
    const info = caseData.caseInfo = caseData.caseInfo || {};
    if (e.side === "ours") {
      info.filingParty = e.proSe ? "SELF" : "REPRESENTED";
      info.counselName = e.proSe ? "" : e.name;
      info.counselBarNumber = e.proSe ? "" : e.bar;
      info.counselFirm = e.proSe ? "" : e.firm;
      if (e.address) info.filerAddress = e.address;
      if (e.phone) info.filerPhone = e.phone;
      if (e.email) info.filerEmail = e.email;
    } else {
      const role = str(caseData.partyRole).toUpperCase() === "DEFENDANT" ? "Plaintiff" : "Defendant";
      const party = str(role === "Plaintiff" ? info.plaintiff : info.defendant) || role;
      info.serveOnName = e.proSe ? `${party}, ${role} (unrepresented)` : `${e.name}, Esq., Counsel for ${role}`;
      info.serveOnAddress = lines(e.firm && !e.proSe ? e.firm : "", e.address, e.email);
    }
  }

  /** The notice's paragraphs (plain HTML strings) for our side's change */
  function noticeParagraphs(e, { party = "", role = "Plaintiff", law = "US" } = {}) {
    const rule = rulesFor(law)[e.kind];
    const who = esc(party || role);
    const contact = [e.address, e.phone, e.email].filter(Boolean).map(esc).join("; ");
    const under = rule ? ` under ${esc(rule)}` : "";
    const serve = contact ? ` All further papers in this action should be served on ${e.proSe ? who : esc(e.name)} at ${contact}.` : "";
    const counsel = `${esc(e.name)}${e.bar ? ` (Bar No. ${esc(e.bar)})` : ""}${e.firm ? ` of ${esc(e.firm)}` : ""}`;
    if (e.kind === "withdrawal") {
      return [
        `${e.prior ? esc(e.prior) : "Counsel of record"} gives notice of withdrawal as counsel for ${role} ${who}${under}.`,
        e.proSe ? `${role} ${who} will represent ${role === "Plaintiff" || role === "Defendant" ? "themselves" : "itself"} in this action going forward.${serve}`
          : `${counsel} will represent ${role} ${who} going forward.${serve}`,
        `${role} ${who} has been notified of this withdrawal and of the obligation to keep the Court informed of a current address and of any hearing or trial dates.`
      ];
    }
    if (e.kind === "substitution") {
      return [
        `${e.proSe ? `${role} ${who}` : counsel} ${e.proSe ? "substitutes as their own representative" : `is substituted as counsel for ${role} ${who}`} in place of ${e.prior ? esc(e.prior) : "prior counsel"}${under}.`,
        `${role} ${who} consents to this substitution${e.prior ? `, and ${esc(e.prior)} consents to withdraw` : ""}.${serve}`
      ];
    }
    return e.proSe
      ? [`${role} ${who} gives notice of appearance in this action, representing ${role === "Plaintiff" || role === "Defendant" ? "themselves" : "itself"} (pro se)${under}.${serve}`]
      : [`${counsel} enters an appearance as counsel for ${role} ${who} in this action${under}.${serve}`];
  }

  const title = e => (e.kind === "withdrawal" ? "NOTICE OF WITHDRAWAL OF COUNSEL" : e.kind === "substitution" ? "NOTICE OF SUBSTITUTION OF COUNSEL" : e.proSe ? "NOTICE OF APPEARANCE PRO SE" : "NOTICE OF APPEARANCE OF COUNSEL");

  return { KINDS, RULES, rulesFor, current, on, clean, record, markFiled, remove, apply, noticeParagraphs, title };
});
