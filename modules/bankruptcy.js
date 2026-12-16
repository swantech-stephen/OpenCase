// Bankruptcy stay (#531): record a party's bankruptcy filing; while the automatic stay is in effect the case's
// deadlines show as paused, and when it ends they resume (11 U.S.C. § 108(c): the later of the original date or 30
// days after the stay ends). Drafts the notice of the filing, and a proof of claim checklist. Pure logic, shared with
// Node tests; the window is open-bankruptcy.js.
//   caseData.bankruptcy = { filings: [{ id, debtor, court, number, chapter, filedOn, endedOn, endReason, barDate }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Bankruptcy = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CHAPTERS = { 7: "Chapter 7 (liquidation)", 11: "Chapter 11 (reorganization)", 13: "Chapter 13 (wage earner's plan)" };
  const END_REASONS = { dismissed: "Bankruptcy case dismissed", discharged: "Discharge entered", relief: "Relief from stay granted", closed: "Bankruptcy case closed" };
  const CITE = "11 U.S.C. § 362";
  const RESUME_CITE = "11 U.S.C. § 108(c)";
  const CHECK = "Whether the stay covers this case, and what it allows, depends on the facts. Check the bankruptcy court's docket and its orders.";
  const ABOUT = [
    "When a party files bankruptcy, an automatic stay usually stops lawsuits to collect a debt from that party, right away.",
    "While the stay is in effect, don't file papers or take steps against the party who filed unless the bankruptcy court allows it (\"relief from stay\").",
    "Claims against other parties who didn't file bankruptcy may be able to go on.",
    "Some matters aren't stayed, such as certain family support and criminal matters.",
    "If you're owed money, you may need to file a proof of claim in the bankruptcy case by its deadline (the \"bar date\")."
  ];
  const DAY = 86400000;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const str = v => (v == null ? "" : String(v)).trim();
  const toUtc = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (iso, n) => new Date(toUtc(iso) + n * DAY).toISOString().slice(0, 10);

  function state(caseData) {
    const b = caseData.bankruptcy && typeof caseData.bankruptcy === "object" && !Array.isArray(caseData.bankruptcy) ? caseData.bankruptcy : {};
    b.filings = Array.isArray(b.filings) ? b.filings.filter(f => f && typeof f === "object") : [];
    caseData.bankruptcy = b;
    return b;
  }
  // Reading never changes the case (a render that wrote here would make a pop-out window save its older copy)
  const filings = caseData => {
    const b = caseData && caseData.bankruptcy;
    return b && typeof b === "object" && Array.isArray(b.filings) ? b.filings.filter(f => f && typeof f === "object") : [];
  };

  function add(caseData, f = {}) {
    const filing = { debtor: str(f.debtor).slice(0, 160), court: str(f.court).slice(0, 160), number: str(f.number).slice(0, 60),
      chapter: CHAPTERS[f.chapter] ? Number(f.chapter) : 0, filedOn: str(f.filedOn), endedOn: "", endReason: "", barDate: ISO.test(str(f.barDate)) ? str(f.barDate) : "" };
    if (!filing.debtor) return { error: "Name the party who filed bankruptcy." };
    if (!ISO.test(filing.filedOn)) return { error: "Enter the date the bankruptcy was filed." };
    const n = filings(caseData).reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1;
    filing.id = `BK${n}`;
    state(caseData).filings.push(filing);
    return { filing };
  }

  function end(caseData, id, { endedOn, endReason } = {}) {
    const f = filings(caseData).find(x => x.id === id);
    if (!f) return { error: "No such bankruptcy filing." };
    if (!ISO.test(str(endedOn))) return { error: "Enter the date the stay ended." };
    if (str(endedOn) < f.filedOn) return { error: "The stay can't end before the filing." };
    f.endedOn = str(endedOn);
    f.endReason = END_REASONS[endReason] ? endReason : "dismissed";
    return { filing: f };
  }

  function remove(caseData, id) {
    const b = state(caseData);
    const before = b.filings.length;
    b.filings = b.filings.filter(f => f.id !== id);
    return b.filings.length < before;
  }

  /** The filing whose stay is in effect on `today`, or null */
  function activeStay(caseData, today) {
    return filings(caseData).find(f => f.filedOn <= today && (!f.endedOn || f.endedOn > today)) || null;
  }

  /**
   * A deadline seen through the stays: paused while a stay is in effect, or moved to 30 days after the stay ended
   * when the original date fell before then. Deadlines due before the filing aren't touched.
   * Returns the entry unchanged, or a copy with { due, paused, steps, stay }.
   */
  function adjust(entry, caseData, today) {
    if (!entry || entry.done || !ISO.test(str(entry.due))) return entry;
    const list = filings(caseData).filter(f => f.filedOn <= entry.due || (entry.servedOn && f.filedOn <= entry.servedOn));
    const active = list.find(f => f.filedOn <= today && (!f.endedOn || f.endedOn > today));
    if (active) {
      return { ...entry, paused: true, stay: active.id,
        steps: [...(entry.steps || []), `Paused: ${active.debtor} filed bankruptcy on ${active.filedOn} (${CITE}). It resumes when the stay ends.`] };
    }
    const ended = list.filter(f => f.endedOn && f.filedOn <= entry.due).sort((a, b) => (a.endedOn < b.endedOn ? 1 : -1))[0];
    if (!ended) return entry;
    const floor = addDays(ended.endedOn, 30);
    if (entry.due >= floor) return entry;
    return { ...entry, due: floor, stay: ended.id, originalDue: entry.due,
      steps: [...(entry.steps || []), `Moved from ${entry.due} to ${floor}: 30 days after the stay ended on ${ended.endedOn} (${RESUME_CITE}). Check this against any order setting a new date.`] };
  }

  /** The notice of the bankruptcy filing for this court */
  function noticeBody(caseData, id, { filer = "The undersigned" } = {}) {
    const f = filings(caseData).find(x => x.id === id);
    if (!f) return "";
    const esc = s => str(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    return `<p>${esc(filer)} gives notice that on ${esc(f.filedOn)}, ${esc(f.debtor)} filed a petition for relief under ${f.chapter ? esc(CHAPTERS[f.chapter].replace(/ \(.*\)$/, "")) : "the Bankruptcy Code"}, Title 11 of the United States Code${f.court ? `, in the ${esc(f.court)}` : ""}${f.number ? `, Case No. ${esc(f.number)}` : ""}.</p>
      <p>Under ${CITE}(a), the filing of the petition operates as a stay of the continuation of judicial proceedings against the debtor, ${esc(f.debtor)}, to the extent provided by law.</p>
      ${f.endedOn ? `<p>The stay ended on ${esc(f.endedOn)} (${esc(END_REASONS[f.endReason] || "")}).</p>` : ""}`;
  }

  /** What to gather to file a proof of claim, with the amount from damages (cents) */
  function proofOfClaim(caseData, id, amountCents = 0, money = v => `$${(v / 100).toFixed(2)}`) {
    const f = filings(caseData).find(x => x.id === id);
    if (!f) return null;
    return {
      form: "Official Form 410 (Proof of Claim)",
      court: f.court, number: f.number, barDate: f.barDate,
      amount: amountCents, amountText: money(amountCents),
      steps: [
        f.barDate ? `File it by the bar date: ${f.barDate}.` : "Find the deadline to file claims (the bar date) on the bankruptcy court's notice; it isn't recorded yet.",
        `Amount owed as of the filing date (${f.filedOn}): ${money(amountCents)} from your damages table; check it.`,
        "Attach the papers that show the debt: contracts, invoices, receipts, the complaint and any judgment.",
        "If you have a lien or security (for example a recorded judgment lien), say so on the form.",
        `Send copies to the debtor${f.chapter ? ` and the trustee (Chapter ${f.chapter})` : ""} as the form says.`
      ]
    };
  }

  return { CHAPTERS, END_REASONS, CITE, RESUME_CITE, CHECK, ABOUT, state, filings, add, end, remove, activeStay, adjust, noticeBody, proofOfClaim };
});
