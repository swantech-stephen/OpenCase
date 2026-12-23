// Property seized by police: civil forfeiture (#989). Police can seize cash, vehicles, phones and other property and
// start a civil forfeiture case against the property itself, sometimes with no criminal charge. The owner usually
// must file a claim (often sworn) within a short time after the notice, or the property can be forfeited by default.
// Federal cases (including state seizures "adopted" by a federal agency) follow the notice letter's deadline and allow
// a hardship release and a petition for remission. Keeps the seizure, the items P1.., the notice and claim deadline,
// the criminal case's status, proof of ownership and lawful source, documents (exhibits), and drafts a claim, a
// request for return and a hardship release request.
//
//   caseData.forfeiture = { agency, caseNo, seizedOn, place, noticeOn, noticeHow, claimDays, claimFiledOn, hearingOn,
//     federal, charged, source, innocent, hardship, items: [{ id: P1, what, kind, value, owner, returnedOn }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.Forfeiture) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Forfeiture = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { cash: "Cash", vehicle: "Vehicle", phone: "Phone or computer", jewelry: "Jewelry", home: "Home or land", other: "Other" };
  const OWNERS = { me: "Mine", shared: "Shared with someone", other: "Someone else's" };
  const HOW = { mail: "Mailed", hand: "Handed to me", published: "Published or posted", none: "No notice yet" };
  const FEDERAL = { no: "State or local", yes: "Federal (or adopted by a federal agency)", unsure: "Not sure" };
  const CHARGED = { none: "No charges", pending: "Charges pending", dismissed: "Dismissed or acquitted", convicted: "Convicted" };
  const DEFAULT_DAYS = 30;
  const DATES = ["seizedOn", "noticeOn", "claimFiledOn", "hearingOn"];
  const TEXT = ["agency", "caseNo", "place", "source", "innocent", "hardship"];
  const TAG = "forfeiture";

  function read(caseData) {
    const t = caseData && caseData.forfeiture && typeof caseData.forfeiture === "object" ? caseData.forfeiture : {};
    const out = { noticeHow: HOW[t.noticeHow] ? t.noticeHow : "none", federal: FEDERAL[t.federal] ? t.federal : "unsure", charged: CHARGED[t.charged] ? t.charged : "none",
      claimDays: Number.isInteger(t.claimDays) && t.claimDays > 0 ? t.claimDays : 0,
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), kind: KINDS[x.kind] ? x.kind : "other", value: stored(x.value), owner: OWNERS[x.owner] ? x.owner : "me", returnedOn: date(x.returnedOn) })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.forfeiture = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["noticeHow", HOW], ["federal", FEDERAL], ["charged", CHARGED]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("claimDays" in f) { if (str(f.claimDays) === "") t.claimDays = 0; else { const n = Number(f.claimDays); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "claimDays is a whole number of days." }; t.claimDays = n; } }
    for (const k of [...TEXT, ...DATES, "noticeHow", "federal", "charged"]) if (k in f) t[k] = str(f[k]);
    if (t.noticeOn && t.noticeHow === "none" && !("noticeHow" in f)) t.noticeHow = "mail";
    return { record: save(caseData, t) };
  }
  function checkItem(f) {
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("owner" in f && !OWNERS[f.owner]) return `owner is one of ${Object.keys(OWNERS).join(", ")}.`;
    if ("returnedOn" in f && str(f.returnedOn) && !ISO.test(str(f.returnedOn))) return "returnedOn should be YYYY-MM-DD.";
    return "";
  }
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe what was taken (for example: $4,200 in cash, 2018 Honda Civic)." };
    const bad = checkItem(f); if (bad) return { error: bad };
    const t = read(caseData), x = { id: `P${t.items.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, what: str(f.what), kind: KINDS[f.kind] ? f.kind : "other", value: dollars(f.value), owner: OWNERS[f.owner] ? f.owner : "me", returnedOn: date(f.returnedOn) };
    t.items.push(x); save(caseData, t); return { item: x };
  }
  function updateItem(caseData, id, f = {}) {
    const t = read(caseData), x = t.items.find(y => y.id === id);
    if (!x) return { error: `No item ${id}.` };
    const bad = checkItem(f); if (bad) return { error: bad };
    for (const k of ["what", "kind", "owner", "returnedOn"]) if (k in f) x[k] = str(f[k]);
    if ("value" in f) x.value = dollars(f.value);
    save(caseData, t); return { item: x };
  }
  function removeItem(caseData, id) { const t = read(caseData), n = t.items.length; t.items = t.items.filter(x => x.id !== id); if (n === t.items.length) return { error: `No item ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), held = t.items.filter(x => !x.returnedOn), days = t.claimDays || DEFAULT_DAYS;
    return { held: held.length, value: held.reduce((s, x) => s + x.value, 0), claimDays: days,
      claimBy: t.noticeOn && !t.claimFiledOn ? addDays(t.noticeOn, days) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), kinds = new Set(t.items.filter(x => !x.returnedOn).map(x => x.kind)), out = [];
    if (!t.noticeOn) out.push("Get a receipt or inventory of what was taken, and watch your mail: the forfeiture notice starts a short clock to file a claim.");
    if (A.claimBy) out.push(`File the claim by ${A.claimBy}${t.claimDays ? "" : " (a 30-day estimate; the notice states the real deadline)"}. Missing it can mean losing the property by default. Send it the way the notice requires and keep proof.`);
    if (A.claimBy && today > A.claimBy) out.push(`The ${A.claimBy} date has passed. Ask right away whether a late claim can be accepted, and why the notice was late or missed if it was.`);
    if (t.federal !== "no") out.push("For a federal forfeiture, the letter gives the deadline (at least 35 days after it was mailed). You can file a claim to go to court, or a petition for remission or mitigation asking the agency to return it; read the letter for which you're choosing.");
    if (t.charged === "pending") out.push("While a criminal case is pending, what you say in a forfeiture claim can be used in it. Talk to the defense lawyer or public defender before filing; you may be able to ask to pause the forfeiture case.");
    if (t.charged === "dismissed" || t.charged === "none") out.push("Many states now require a criminal conviction before most property can be forfeited, or let you get it back when charges are dropped. Check your state's law.");
    if (t.items.some(x => x.owner !== "me") || t.innocent) out.push("If the property belongs to someone who didn't know about or allow any wrongdoing (a lent car, a shared account), that owner may have an innocent-owner defense and should file their own claim.");
    if (kinds.has("cash") && !t.source) out.push("For cash, gather proof of where it came from: bank withdrawals, pay stubs, a sale receipt, tax returns.");
    if (kinds.has("vehicle") || kinds.has("home") || t.hardship) out.push("If losing the property causes hardship (a car needed for work, a home), you can ask for its release while the case goes on; federal law and many states allow a hardship release.");
    if (kinds.has("phone")) out.push("For a phone or computer, ask for its return once any data is copied; it is often held as evidence rather than for forfeiture.");
    if (A.value) out.push(`About ${money(A.value)} in property is still held.`);
    out.push("Forfeiture rules are technical and vary by state; a lawyer or legal aid office can check your deadline and options. Some offer help for free.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (name, sworn) => (sworn ? p("I declare under penalty of perjury that the foregoing is true and correct.") : "") + p(`${esc(name) || "[your name]"}<br>[address, phone, email]<br>Date: ________ Signature: ________________`);
  const list = items => (items.length ? `<ol>${items.map(x => `<li>${esc(x.what)}${x.value ? ` (about ${money(x.value)})` : ""}${x.owner !== "me" ? ` (${esc(OWNERS[x.owner].toLowerCase())})` : ""}</li>`).join("")}</ol>` : p("[list each item taken]"));
  const re = t => p(`Re: ${t.caseNo ? `Seizure / case no. ${esc(t.caseNo)}` : "Property seized"}${t.seizedOn ? ` on ${longDate(t.seizedOn)}` : ""}${t.place ? ` at ${esc(t.place)}` : ""}`);
  function claimHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), held = t.items.filter(x => !x.returnedOn);
    return p(longDate(today)) + p(`To: ${esc(t.agency) || "[agency or court named in the notice]"}`) + re(t)
      + p("CLAIM OF OWNERSHIP") + p(`I, ${esc(name) || "[your name]"}, claim the following property and contest its forfeiture:`) + list(held)
      + p(`My interest: ${held.some(x => x.owner === "shared") ? "I own this property together with another person." : "I am the owner of this property."} ${t.source ? `How I acquired it: ${esc(t.source)}` : "[how and when you got it: purchase, pay, gift, inheritance]"}`)
      + (t.innocent ? p(`I did not know of, or consent to, any illegal use of this property: ${esc(t.innocent)}`) : "")
      + p("I ask that the property be returned to me.") + sign(name, true);
  }
  function returnHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), held = t.items.filter(x => !x.returnedOn);
    return p(longDate(today)) + p(`To: ${esc(t.agency) || "[police department or prosecutor]"}`) + re(t)
      + p("I ask for the return of the following property:") + list(held)
      + p(t.charged === "dismissed" ? "The criminal charges were dismissed, so there is no reason to keep it." : t.charged === "none" ? "No one has been charged with a crime." : "It is not needed as evidence, or a copy or photograph would serve.")
      + p(`Please tell me in writing by ${longDate(addDays(today, 14))} when and where I can pick it up, or the reason it is being kept and any case number.`) + sign(name, false);
  }
  function hardshipHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), held = t.items.filter(x => !x.returnedOn);
    return p(longDate(today)) + p(`To: ${esc(t.agency) || "[agency or court]"}`) + re(t)
      + p("REQUEST FOR RELEASE OF PROPERTY BECAUSE OF HARDSHIP") + p("I ask for the release of this property while the forfeiture case is pending:") + list(held)
      + p(`Keeping it causes substantial hardship: ${esc(t.hardship) || "[for example: I can't get to work, care for my children or keep my home]"}`)
      + p("I have ties to the community and will keep the property available and insured; I agree to reasonable conditions.") + sign(name, true);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.claimBy) out.push({ id: "frf-claim", type: "deadline", kind: "forfeiture", title: `File the forfeiture claim${t.claimDays ? "" : " (estimate; the notice states the deadline)"}`, due: A.claimBy, rule: `${A.claimDays} days after the notice`, steps: ["File the claim the way the notice requires and keep proof."], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (t.hearingOn) out.push({ id: "frf-hearing", type: "deadline", kind: "forfeiture", title: "Forfeiture hearing", due: t.hearingOn, rule: "Set by the court", steps: ["Bring proof of ownership and lawful source."], servedOn: t.claimFiledOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, OWNERS, HOW, FEDERAL, CHARGED, TAG, read, set, addItem, updateItem, removeItem, attachDocs, analysis, warnings, claimHtml, returnHtml, hardshipHtml, deadlineEntries, money };
});
