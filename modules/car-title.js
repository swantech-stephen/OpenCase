// Car title or registration problem (#1036): a dealer or private seller doesn't deliver the title, a temporary tag runs
// out, a lender doesn't release its lien after payoff, or the title comes back branded (salvage, flood, rebuilt) when
// nobody said so. Keeps the vehicle (VIN, year, make, model), the sale (date, seller, dealer or private, price,
// temporary tag expiration), the title status, a brand and whether it was disclosed, the lienholder, payoff date and
// the release days in the state's rule, each contact C1.. with the seller, lender or motor vehicle agency, and documents
// (exhibits). Flags a temporary tag about to run out without a title, a title not delivered 30 days after the sale,
// a lien not released after payoff, an undisclosed brand and a VIN that isn't 17 characters. Drafts a demand to
// deliver the title, a demand to release the lien and a complaint to the dealer board or motor vehicle agency.
//
//   caseData.carTitle = { vin, year, make, model, boughtOn, seller, sellerKind, price, tagExpires, status, brand,
//     disclosed, lender, paidOffOn, releaseDays, contacts: [{ id, date, who, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.CarTitle) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CarTitle = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };

  const SELLERS = { dealer: "Dealer", private: "Private seller" };
  const STATUS = { waiting: "Haven't gotten the title", received: "Got the title", lien: "Title still shows a lien", wrong: "Title has wrong information" };
  const BRANDS = { none: "No brand", salvage: "Salvage", rebuilt: "Rebuilt or reconstructed", flood: "Flood", lemon: "Lemon buyback", other: "Other brand" };
  const WHO = { seller: "Seller", lender: "Lender", agency: "Motor vehicle agency", other: "Other" };
  const TAG = "car-title";
  const DELIVER_DAYS = 30;
  const NEAR = 10;
  const DATES = ["boughtOn", "tagExpires", "paidOffOn"];

  function read(caseData) {
    const t = caseData && caseData.carTitle && typeof caseData.carTitle === "object" ? caseData.carTitle : {};
    return { vin: str(t.vin).toUpperCase(), year: /^\d{4}$/.test(str(t.year)) ? str(t.year) : "", make: str(t.make), model: str(t.model), boughtOn: date(t.boughtOn), seller: str(t.seller),
      sellerKind: SELLERS[t.sellerKind] ? t.sellerKind : "dealer", price: stored(t.price), tagExpires: date(t.tagExpires), status: STATUS[t.status] ? t.status : "waiting",
      brand: BRANDS[t.brand] ? t.brand : "none", disclosed: t.disclosed === true, lender: str(t.lender), paidOffOn: date(t.paidOffOn), releaseDays: whole(t.releaseDays),
      contacts: (Array.isArray(t.contacts) ? t.contacts : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), who: WHO[x.who] ? x.who : "seller", note: str(x.note) })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.carTitle = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["sellerKind", SELLERS], ["status", STATUS], ["brand", BRANDS]]) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("year" in f && str(f.year) && !/^\d{4}$/.test(str(f.year))) return { error: "year should be four digits." };
    for (const k of ["vin", "year", "make", "model", "seller", "lender", ...DATES]) if (k in f) t[k] = k === "vin" ? str(f[k]).toUpperCase() : str(f[k]);
    for (const [k, d] of [["sellerKind", "dealer"], ["status", "waiting"], ["brand", "none"]]) if (k in f) t[k] = str(f[k]) || d;
    if ("price" in f) t.price = dollars(f.price);
    if ("disclosed" in f) t.disclosed = yes(f.disclosed);
    if ("releaseDays" in f) t.releaseDays = whole(f.releaseDays);
    return { record: save(caseData, t) };
  }
  function addContact(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (str(f.who) && !WHO[f.who]) return { error: `who is one of ${Object.keys(WHO).join(", ")}.` };
    const t = read(caseData), x = { id: `C${t.contacts.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, date: str(f.date), who: str(f.who) || "seller", note: str(f.note) };
    t.contacts.push(x); save(caseData, t); return { item: x };
  }
  function removeContact(caseData, id) {
    const t = read(caseData), n = t.contacts.length;
    t.contacts = t.contacts.filter(y => y.id !== id);
    if (t.contacts.length === n) return { error: `No contact ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), noTitle = t.status === "waiting";
    const tagLeft = t.tagExpires && noTitle ? days(today, t.tagExpires) : null;
    const deliverBy = t.boughtOn && noTitle ? addDays(t.boughtOn, DELIVER_DAYS) : "";
    const releaseBy = t.paidOffOn && t.status === "lien" ? addDays(t.paidOffOn, t.releaseDays || DELIVER_DAYS) : "";
    return { tagLeft, tagNear: tagLeft != null && tagLeft >= 0 && tagLeft <= NEAR, tagExpired: tagLeft != null && tagLeft < 0, deliverBy, notDelivered: !!deliverBy && today > deliverBy,
      releaseBy, releaseLate: !!releaseBy && today > releaseBy, hiddenBrand: t.brand !== "none" && !t.disclosed, badVin: !!t.vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(t.vin) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.vin || !t.seller || !t.boughtOn) out.push("Enter the VIN (on the dashboard and the door frame), the seller and the date you bought the car.");
    if (A.badVin) out.push("A VIN has 17 letters and numbers and never uses I, O or Q. Check it against the car.");
    if (A.tagNear) out.push(`The temporary tag runs out in ${A.tagLeft} day${A.tagLeft === 1 ? "" : "s"} (${longDate(t.tagExpires)}) and you don't have the title. Ask the seller in writing now; the motor vehicle agency may issue another temporary permit.`);
    else if (A.tagExpired) out.push(`The temporary tag ran out on ${longDate(t.tagExpires)}. Driving without valid registration can mean a ticket or a tow; ask the agency about a new permit.`);
    if (A.notDelivered) out.push(`${DELIVER_DAYS} days have passed since the sale (${longDate(A.deliverBy)}) without the title. Many states require a dealer to deliver it within about that time; some let you cancel the sale.`);
    if (A.releaseLate) out.push(`The loan was paid off on ${longDate(t.paidOffOn)} but the lien still shows${t.releaseDays ? `; the state rule you entered gives the lender ${t.releaseDays} days` : ". Most states give lenders a short time to release a lien after payoff; find yours and enter it"}.`);
    if (A.hiddenBrand) out.push(`The title is branded ${BRANDS[t.brand].toLowerCase()} and the seller didn't tell you. A hidden brand can be grounds to cancel the sale or for damages; see Car dealer problems.`);
    out.push("Dealers are licensed by the state; the dealer board or motor vehicle agency takes complaints.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone]")}`);
  const car = t => `${[t.year, t.make, t.model].filter(Boolean).map(esc).join(" ") || "[vehicle]"}${t.vin ? `, VIN ${esc(t.vin)}` : ""}`;

  function titleHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.seller) || "[seller]"}`) + p(`Re: Title for ${car(t)}`)
      + p(`I bought this vehicle from you${t.boughtOn ? ` on ${longDate(t.boughtOn)}` : ""}${t.price ? ` for ${money(t.price)}` : ""}. I still don't have the title${t.tagExpires ? `, and the temporary tag ${t.tagExpires < today ? "ran out" : "runs out"} on ${longDate(t.tagExpires)}` : ""}.`)
      + p("Please deliver the title, signed over to me, or file the registration with the motor vehicle agency, within 7 days, and tell me in writing when it's done. If you can't, I ask you to cancel the sale and refund what I paid.") + sign(name);
  }
  function releaseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.lender) || "[lender]"}`) + p(`Re: Lien release for ${car(t)}`)
      + p(`I paid off the loan on this vehicle${t.paidOffOn ? ` on ${longDate(t.paidOffOn)}` : ""}. The title still shows your lien.`)
      + p(`Please release the lien${t.releaseDays ? `, as state law requires within ${t.releaseDays} days of payoff,` : ""} and send me the release or the clear title.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), issues = [];
    if (A.notDelivered) issues.push(`The title wasn't delivered within ${DELIVER_DAYS} days of the sale${t.boughtOn ? ` on ${longDate(t.boughtOn)}` : ""}.`);
    if (A.tagExpired || A.tagNear) issues.push(`The temporary tag ${A.tagExpired ? "ran out" : "runs out"} on ${longDate(t.tagExpires)}.`);
    if (A.hiddenBrand) issues.push(`The title is branded ${BRANDS[t.brand].toLowerCase()}, which wasn't disclosed.`);
    if (A.releaseLate) issues.push(`The lien wasn't released after payoff on ${longDate(t.paidOffOn)}.`);
    for (const c of t.contacts) issues.push(`${longDate(c.date)} (${esc(WHO[c.who].toLowerCase())}): ${esc(c.note) || "contacted"}`);
    return p(longDate(today)) + p(`To: ${t.sellerKind === "dealer" ? "State dealer licensing board and motor vehicle agency" : "State motor vehicle agency"}`)
      + p(`Re: ${esc(t.seller) || "[seller]"}; ${car(t)}`) + `<ul>${(issues.length ? issues : ["[what went wrong]"]).map(x => `<li>${x}</li>`).join("")}</ul>`
      + p("I ask for help getting the title and registration.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.tagLeft != null) out.push({ id: "ctt-tag", type: "deadline", kind: "car-title", title: "Temporary tag runs out", due: t.tagExpires, rule: "Date on the temporary tag",
      steps: ["Get the title or a new permit before then."], servedOn: t.boughtOn, method: "", count: 1, done: false });
    if (A.releaseBy) out.push({ id: "ctt-release", type: "deadline", kind: "car-title", title: `Lien release due${t.lender ? ` from ${t.lender}` : ""}`, due: A.releaseBy,
      rule: t.releaseDays ? `${t.releaseDays} days after payoff (state rule entered)` : `${DELIVER_DAYS} days after payoff (enter your state's number)`, steps: ["If not released, send the release demand."], servedOn: t.paidOffOn, method: "", count: 1, done: false });
    return out;
  }

  return { SELLERS, STATUS, BRANDS, WHO, TAG, read, set, addContact, removeContact, attachDocs, analysis, warnings, titleHtml, releaseHtml, complaintHtml, deadlineEntries, money };
});
