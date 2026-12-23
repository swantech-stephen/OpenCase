// Unclaimed property (#936). Money from old bank accounts, utility deposits, refunds, final paychecks, insurance
// and estates goes to the state's unclaimed property office after a few years, and anyone can search and claim it
// for free. This keeps where to search (each state lived or worked in, MissingMoney.com, and federal sources: savings
// bonds, IRS refunds, pensions, FHA refunds), the claims (state, holder, amount, claim number, documents asked for,
// filed and paid), and warns about finders who charge a fee and letters asking for money up front. Drafts a claim
// cover letter and a follow-up after 90 days without word.
//
//   caseData.unclaimedProperty = { owner, deceased, finderFee (percent), notes,
//     searches: [{ state, searchedOn, found }], federal: { key: YYYY-MM-DD },
//     claims: [{ id, state, holder, amount (cents), claimNo, docs, filedOn, paidOn, paid (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.UnclaimedProperty) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UnclaimedProperty = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const fromInput = v => (typeof v === "number" ? Math.round(v * 100) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const date = v => (ISO.test(str(v)) ? str(v) : "");

  /** Places outside the states to look, each with what's held there */
  const FEDERAL = {
    missingmoney: { label: "MissingMoney.com", what: "Searches most states' unclaimed property at once (still check each state's own site)" },
    treasury: { label: "TreasuryDirect Treasury Hunt", what: "Matured savings bonds that stopped earning interest" },
    irs: { label: "IRS (Where's My Refund, or call)", what: "Tax refunds returned as undeliverable" },
    pbgc: { label: "PBGC unclaimed pensions", what: "Pensions from companies whose plans ended" },
    hud: { label: "HUD FHA refunds", what: "Mortgage insurance refunds on FHA loans paid off early" },
    life: { label: "NAIC Life Insurance Policy Locator", what: "Life insurance and annuities in the name of someone who died" }
  };
  const DATES = ["filedOn", "paidOn"];

  function read(caseData) {
    const t = caseData && caseData.unclaimedProperty && typeof caseData.unclaimedProperty === "object" ? caseData.unclaimedProperty : {};
    const fee = Number(t.finderFee);
    const fed = t.federal && typeof t.federal === "object" ? t.federal : {};
    const seen = new Set();
    return {
      owner: str(t.owner), deceased: t.deceased === true || t.deceased === "true", finderFee: Number.isFinite(fee) && fee > 0 && fee <= 100 ? fee : 0, notes: str(t.notes),
      searches: (Array.isArray(t.searches) ? t.searches : []).map(s => ({ state: str(s && s.state).toUpperCase(), searchedOn: date(s && s.searchedOn), found: s && (s.found === true || s.found === "true") }))
        .filter(s => /^[A-Z]{2}$/.test(s.state) && !seen.has(s.state) && seen.add(s.state)).sort((a, b) => a.state.localeCompare(b.state)),
      federal: Object.fromEntries(Object.keys(FEDERAL).filter(k => ISO.test(str(fed[k]))).map(k => [k, str(fed[k])])),
      claims: (Array.isArray(t.claims) ? t.claims : []).filter(c => c && str(c.id)).map(c => ({ id: str(c.id), state: str(c.state).toUpperCase().slice(0, 2), holder: str(c.holder), amount: cents(c.amount), claimNo: str(c.claimNo), docs: str(c.docs), filedOn: date(c.filedOn), paidOn: date(c.paidOn), paid: cents(c.paid) }))
    };
  }
  const save = (caseData, t) => { caseData.unclaimedProperty = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("finderFee" in f && str(f.finderFee) && !(Number(f.finderFee) >= 0 && Number(f.finderFee) <= 100)) return { error: "finderFee is a percent from 0 to 100." };
    if ("owner" in f) t.owner = str(f.owner);
    if ("notes" in f) t.notes = str(f.notes);
    if ("deceased" in f) t.deceased = f.deceased === true || f.deceased === "true";
    if ("finderFee" in f) t.finderFee = Number(f.finderFee) || 0;
    return { record: save(caseData, t) };
  }
  /** A state to search: { state, searchedOn, found } (adds it, or updates it if it's already listed) */
  function setSearch(caseData, f = {}) {
    const st = str(f.state).toUpperCase();
    if (!/^[A-Z]{2}$/.test(st)) return { error: "state is a two-letter code, like GA." };
    if (str(f.searchedOn) && !ISO.test(str(f.searchedOn))) return { error: "searchedOn should be YYYY-MM-DD." };
    const t = read(caseData), had = t.searches.find(s => s.state === st), s = had || { state: st, searchedOn: "", found: false };
    if ("searchedOn" in f) s.searchedOn = str(f.searchedOn);
    if ("found" in f) s.found = f.found === true || f.found === "true";
    if (!had) t.searches.push(s);
    save(caseData, t);
    return { search: s };
  }
  function removeSearch(caseData, state) {
    const t = read(caseData), n = t.searches.length, st = str(state).toUpperCase();
    t.searches = t.searches.filter(s => s.state !== st);
    if (t.searches.length === n) return { error: `${st} isn't listed.` };
    save(caseData, t);
    return { removed: st };
  }
  /** Marks a federal source as checked on a date, or clears it with "" */
  function setFederal(caseData, key, on) {
    if (!FEDERAL[key]) return { error: `source is one of ${Object.keys(FEDERAL).join(", ")}.` };
    if (str(on) && !ISO.test(str(on))) return { error: "Give the date as YYYY-MM-DD." };
    const t = read(caseData);
    if (str(on)) t.federal[key] = str(on); else delete t.federal[key];
    save(caseData, t);
    return { federal: t.federal };
  }

  function addClaim(caseData, f = {}) {
    if (!str(f.holder) && !str(f.state)) return { error: "Who held the money, or which state has it?" };
    if (str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    for (const k of DATES) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = read(caseData), c = { id: id(), state: str(f.state).toUpperCase(), holder: str(f.holder), amount: fromInput(f.amount), claimNo: str(f.claimNo), docs: str(f.docs), filedOn: str(f.filedOn), paidOn: str(f.paidOn), paid: fromInput(f.paid) };
    t.claims.push(c); save(caseData, t);
    return { claim: c };
  }
  function updateClaim(caseData, cid, f = {}) {
    const t = read(caseData), c = t.claims.find(x => x.id === cid);
    if (!c) return { error: `No claim ${cid}.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    ["holder", "claimNo", "docs"].forEach(k => { if (k in f) c[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) c[k] = str(f[k]); });
    if ("state" in f) c.state = str(f.state).toUpperCase();
    ["amount", "paid"].forEach(k => { if (k in f) c[k] = fromInput(f[k]); });
    save(caseData, t);
    return { claim: c };
  }
  function removeClaim(caseData, cid) {
    const t = read(caseData), n = t.claims.length;
    t.claims = t.claims.filter(x => x.id !== cid);
    if (t.claims.length === n) return { error: `No claim ${cid}.` };
    save(caseData, t);
    return { removed: cid };
  }

  /** A claim's state: "draft" (not filed), "waiting", "late" (90 days, no payment), "paid" */
  function claimStatus(c, today = todayIso()) {
    if (c.paidOn || c.paid) return "paid";
    if (!c.filedOn) return "draft";
    return today >= addDays(c.filedOn, 90) ? "late" : "waiting";
  }
  function totals(caseData) {
    const t = read(caseData);
    return { found: t.claims.reduce((s, c) => s + c.amount, 0), paid: t.claims.reduce((s, c) => s + c.paid, 0), claims: t.claims.length, searched: t.searches.filter(s => s.searchedOn).length };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    out.push("Searching and claiming is free on the state's own website. Look in every state where you lived or worked, and under old names and misspellings.");
    if (!t.searches.length) out.push("Add the states to search: every state where the owner lived, worked or had an account.");
    const unsearched = t.searches.filter(s => !s.searchedOn).map(s => s.state);
    if (unsearched.length) out.push(`Not searched yet: ${unsearched.join(", ")}.`);
    if (t.deceased) out.push("For a person who died, the state asks for the death certificate and papers showing who is entitled: letters from the probate court, or a small estate affidavit where the amount is small. Open Small estate.");
    if (t.finderFee) out.push(`A finder wants ${t.finderFee}% of the money. You can claim it yourself for free, and many states cap finder fees or don't allow an agreement until after the property has been held for a while. Read the state's rules before signing.`);
    out.push("The state never charges to return your money. A letter or call asking for a fee up front, or for bank or card details, is a scam.");
    t.claims.filter(c => claimStatus(c, today) === "late").forEach(c => out.push(`No payment yet on ${c.holder || c.state || "a claim"}${c.claimNo ? ` (claim ${c.claimNo})` : ""}, filed ${c.filedOn}: ask the state for a status update.`));
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const claimFor = (caseData, cid) => read(caseData).claims.find(x => x.id === cid) || read(caseData).claims[0] || null;
  function coverHtml(caseData, cid, { name = "" } = {}) {
    const t = read(caseData), c = claimFor(caseData, cid) || {};
    const docs = str(c.docs).split(/\n|;/).map(str).filter(Boolean);
    return p(`To: ${c.state ? `${esc(c.state)} unclaimed property office` : "[state unclaimed property office]"}`)
      + p(`Re: Claim${c.claimNo ? ` no. ${esc(c.claimNo)}` : ""}${c.holder ? `, property reported by ${esc(c.holder)}` : ""}${c.amount ? ` (${money(c.amount)})` : ""}`)
      + p(`I claim the property listed above${t.owner ? ` held in the name of ${esc(t.owner)}` : ""}${t.deceased ? ", who has died; I am claiming as the person entitled to the estate's property" : ""}. Enclosed:`)
      + `<ol>${(docs.length ? docs : ["The signed claim form", "A copy of my photo ID", "Proof of my address at the time (a bill or statement)"].concat(t.deceased ? ["The death certificate", "Papers showing I am entitled (letters of administration or a small estate affidavit)"] : [])).map(d => `<li>${esc(d)}</li>`).join("")}</ol>`
      + p("Please let me know if you need anything else.") + p(`${esc(name) || "[your name]"}`);
  }
  function followHtml(caseData, cid, { name = "" } = {}) {
    const c = claimFor(caseData, cid) || {};
    return p(`To: ${c.state ? `${esc(c.state)} unclaimed property office` : "[state unclaimed property office]"}`)
      + p(`Re: Status of claim${c.claimNo ? ` no. ${esc(c.claimNo)}` : ""}`)
      + p(`I filed this claim${c.filedOn ? ` on ${longDate(c.filedOn)}` : ""}${c.holder ? ` for property reported by ${esc(c.holder)}` : ""} and haven't heard back. Please tell me its status and whether you need anything more from me.`)
      + p(`${esc(name) || "[your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.unclaimedProperty) return [];
    return read(caseData).claims.filter(c => claimStatus(c, today) === "waiting").map(c => ({ id: `ucl-follow-${c.id}`, type: "watch", kind: "unclaimed-property", title: `Check on the ${c.state || ""} unclaimed property claim${c.holder ? ` (${c.holder})` : ""}`.replace("the  ", "the "), due: addDays(c.filedOn, 90), rule: "90 days after filing (a reminder, not a legal deadline)", steps: ["If it hasn't been paid, send the status request."], servedOn: "", method: "", count: 1, done: false }));
  }

  return { FEDERAL, read, set, setSearch, removeSearch, setFederal, addClaim, updateClaim, removeClaim, claimStatus, totals, warnings, coverHtml, followHtml, deadlineEntries, money };
});
