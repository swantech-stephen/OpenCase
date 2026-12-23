// Defective product or warranty (#863). A product that broke or a seller that won't honor the warranty: the product,
// the seller and the maker, the purchase, the written warranty's kind and length, each repair request and answer,
// and safety. Explains the implied warranty of merchantability (UCC § 2-314), the written warranty under Magnuson-Moss
// (15 U.S.C. § 2301 et seq.), notice to the seller within a reasonable time (UCC § 2-607(3)) and the usual four-year
// time limit from delivery (UCC § 2-725). Drafts a notice of breach, a demand letter and a small claims statement.
// Kept as:
//
//   caseData.productWarranty = { product, model, serial, seller, maker, boughtOn, deliveredOn, price (cents),
//     paidWith: ""|credit|debit|cash|financed|other, warrantyKind: ""|full|limited|none|asIs, warrantyMonths, problem,
//     failedOn, unsafe, injured, recallChecked, noticeSentOn, demandSentOn, demandDays, want: ""|repair|replace|refund,
//     status: ""|waiting|refused|offered|resolved, notes, repairs: [{ id, date, who, asked, answer }] }
//
// Pure logic with no DOM code, shared by the browser (window.ProductWarranty) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProductWarranty = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => {
    const [y, m, day] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  // Stored amounts are cents (numbers); typed amounts are dollars (strings).
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const num = (v, d, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n <= max ? n : d; };

  const WARRANTY = { full: "Full written warranty", limited: "Limited written warranty", none: "No written warranty", asIs: "Sold \"as is\"" };
  const PAID = { credit: "Credit card", debit: "Debit card", cash: "Cash or check", financed: "Store financing", other: "Other" };
  const WANT = { repair: "Repair it", replace: "Replace it", refund: "Refund my money" };
  const STATUS = { waiting: "Waiting for an answer", refused: "Refused", offered: "Made an offer", resolved: "Resolved" };
  const WHO = { seller: "Seller", maker: "Maker", shop: "Repair shop" };
  const TEXT = ["product", "model", "serial", "seller", "maker", "problem", "notes"];
  const DATES = ["boughtOn", "deliveredOn", "failedOn", "noticeSentOn", "demandSentOn"];
  const FLAGS = ["unsafe", "injured", "recallChecked"];
  const PICK = { warrantyKind: WARRANTY, paidWith: PAID, want: WANT, status: STATUS };

  function read(caseData) {
    const t = caseData && caseData.productWarranty && typeof caseData.productWarranty === "object" ? caseData.productWarranty : {};
    const out = { price: amount(t.price), warrantyMonths: num(t.warrantyMonths, 0, 600), demandDays: num(t.demandDays, 14, 90),
      repairs: (Array.isArray(t.repairs) ? t.repairs : []).filter(x => x && typeof x === "object").map(x => ({
        id: str(x.id), date: ISO.test(str(x.date)) ? str(x.date) : "", who: WHO[x.who] ? x.who : "seller", asked: str(x.asked), answer: str(x.answer) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = t[k] === true; });
    Object.entries(PICK).forEach(([k, map]) => { out[k] = map[t[k]] ? t[k] : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.productWarranty = t; return t; };
  const truthy = v => v === true || v === "true" || v === "on";

  /** price is in dollars */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of Object.entries(PICK)) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of: ${Object.keys(map).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = truthy(f[k]); });
    Object.keys(PICK).forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("price" in f) t.price = dollars(f.price);
    if ("warrantyMonths" in f) t.warrantyMonths = num(f.warrantyMonths, 0, 600);
    if ("demandDays" in f) t.demandDays = num(f.demandDays, 14, 90);
    save(caseData, t);
    return { record: t };
  }

  function addRepair(caseData, f = {}) {
    if (!str(f.asked)) return { error: "Say what you asked for (for example, a repair under warranty)." };
    if (str(f.date) && !ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    const t = read(caseData), r = { id: id(), date: str(f.date), who: WHO[f.who] ? f.who : "seller", asked: str(f.asked).slice(0, 500), answer: str(f.answer).slice(0, 500) };
    t.repairs.push(r);
    t.repairs.sort((p, q) => (p.date || "9999").localeCompare(q.date || "9999"));
    save(caseData, t);
    return { repair: r };
  }

  function removeRepair(caseData, rid) {
    const t = read(caseData), n = t.repairs.length;
    t.repairs = t.repairs.filter(x => x.id !== rid);
    if (t.repairs.length === n) return { error: `No repair request ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function dates(caseData) {
    const t = read(caseData), start = t.deliveredOn || t.boughtOn;
    return {
      warrantyEnds: start && t.warrantyMonths && (t.warrantyKind === "full" || t.warrantyKind === "limited") ? addMonths(start, t.warrantyMonths) : "",
      limitBy: start ? addMonths(start, 48) : "",
      demandAnswerBy: t.demandSentOn ? addDays(t.demandSentOn, t.demandDays) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    if (t.unsafe || t.injured) out.push("Stop using it and keep it as it is: don't repair, throw away or return it until you have photos and the other side has had a chance to inspect it. Report it at SaferProducts.gov.");
    if (t.injured) out.push("An injury claim is different from a warranty claim and often has a shorter time limit (in some states one or two years). Write down what happened and get medical records.");
    if (!t.recallChecked) out.push("Check for a recall at cpsc.gov/Recalls (or nhtsa.gov for car parts and car seats); a recall can mean a free repair, replacement or refund.");
    if (!t.boughtOn) out.push("Enter the purchase date and find the receipt, order confirmation or card statement.");
    if (t.warrantyKind === "asIs") out.push("\"As is\" can take away the implied warranty in many states, but not where state law forbids it for consumer goods, and not if the seller also gave a written warranty or a service contract within 90 days (15 U.S.C. § 2308).");
    else out.push("Goods sold by a merchant come with an implied promise that they work for their ordinary purpose (UCC § 2-314). A seller that gives a written warranty can't take that promise away, only limit how long it lasts (15 U.S.C. § 2308).");
    if (d.warrantyEnds) out.push(d.warrantyEnds < today ? `The written warranty ended ${d.warrantyEnds}. If the problem started before then, say so; the implied warranty may still help.` : `The written warranty runs to ${d.warrantyEnds}. Ask for the repair in writing before then.`);
    if (t.warrantyKind === "full" && t.repairs.length >= 2) out.push("Under a full warranty, if it can't be fixed after a reasonable number of tries, you can choose a refund or a replacement (15 U.S.C. § 2304(a)(4)).");
    else if (t.repairs.length >= 3) out.push(`${t.repairs.length} repair requests so far. After repeated failed repairs, ask in writing for a replacement or refund.`);
    if (!t.noticeSentOn) out.push("Tell the seller in writing that it's defective within a reasonable time of finding out; waiting too long can cost the claim (UCC § 2-607(3)). Send it to the maker too if there's a written warranty.");
    if (d.demandAnswerBy && t.status !== "resolved") out.push(d.demandAnswerBy < today ? `The answer date in your demand (${d.demandAnswerBy}) has passed. Consider small claims.` : `You asked for an answer by ${d.demandAnswerBy}.`);
    if (t.paidWith === "credit" && t.price > 5000) out.push("Paid by credit card: you may be able to raise the defect with the card issuer and withhold payment of the unpaid amount (15 U.S.C. § 1666i) if you first tried in good faith to resolve it with the seller. See Card charge dispute.");
    if (t.warrantyKind === "full" || t.warrantyKind === "limited") out.push("If you win a claim under a written warranty, the court may order the other side to pay your costs and attorney's fees (15 U.S.C. § 2310(d)(2)), which can make a lawyer willing to help.");
    if (d.limitBy) out.push(d.limitBy < today ? `The usual time limit for a warranty claim (4 years from delivery, UCC § 2-725) ended ${d.limitBy}. Check your state's law.` : `Time limit for a warranty claim: usually 4 years from delivery (UCC § 2-725), so about ${d.limitBy}. Your state or the contract may make it shorter.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const item = t => `${esc(t.product || "[product]")}${t.model ? `, model ${esc(t.model)}` : ""}${t.serial ? `, serial ${esc(t.serial)}` : ""}`;
  const bought = t => `${t.boughtOn ? ` on ${esc(longDate(t.boughtOn))}` : ""}${t.seller ? ` from ${esc(t.seller)}` : ""}${t.price ? ` for ${money(t.price)}` : ""}`;
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);
  const to = t => p(`${esc(t.seller || "[Seller]")}${t.maker ? `<br>${esc(t.maker)} (manufacturer)` : ""}<br>[Address]`);
  const history = t => t.repairs.length ? p(`I asked for help ${t.repairs.length} time${t.repairs.length === 1 ? "" : "s"}: ${t.repairs.map(r => `${r.date ? esc(longDate(r.date)) + ", " : ""}${esc(WHO[r.who].toLowerCase())}: ${esc(r.asked)}${r.answer ? ` (answer: ${esc(r.answer)})` : ""}`).join("; ")}.`) : "";

  function noticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + to(t) + p(`<strong>Re: Notice of defect and breach of warranty: ${item(t)}</strong>`) +
      p(`I bought ${item(t)}${bought(t)}.${t.failedOn ? ` On ${esc(longDate(t.failedOn))}` : " It"} ${t.failedOn ? "it " : ""}stopped working as it should: ${esc(t.problem || "[describe the defect]")}.`) +
      p(`This is notice that the product is defective and that I consider it a breach of ${t.warrantyKind === "full" || t.warrantyKind === "limited" ? "the written warranty and " : ""}the implied warranty of merchantability.`) + history(t) +
      p(`Please ${t.want === "refund" ? "refund the purchase price" : t.want === "replace" ? "replace the product" : "repair the product at no charge"} and tell me in writing how you will do it. I have kept the product and the receipt.${t.unsafe ? " The defect is a safety hazard, and I have stopped using it." : ""}`) + sign(name);
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), ask = t.want === "repair" ? "repair the product at no cost" : t.want === "replace" ? "replace the product" : `refund ${t.price ? money(t.price) : "the purchase price"}`;
    return p(esc(longDate(today))) + to(t) + p(`<strong>Re: Demand: ${item(t)}</strong>`) +
      p(`I bought ${item(t)}${bought(t)}. It is defective: ${esc(t.problem || "[describe the defect]")}.${t.noticeSentOn ? ` I gave written notice on ${esc(longDate(t.noticeSentOn))}.` : ""}`) + history(t) +
      p(`Goods sold by a merchant must be fit for their ordinary purpose (UCC § 2-314)${t.warrantyKind === "full" || t.warrantyKind === "limited" ? ", and you gave a written warranty covered by the Magnuson-Moss Warranty Act (15 U.S.C. § 2301 et seq.)" : ""}. The product does not meet that promise.`) +
      p(`I ask that you ${ask}${t.injured || t.unsafe ? " and pay for the other losses the defect caused: [list]" : ""} within ${t.demandDays} days of this letter. If not, I intend to file a claim in small claims court${t.warrantyKind === "full" || t.warrantyKind === "limited" ? " and ask for my costs and fees under 15 U.S.C. § 2310(d)" : ""}.`) + sign(name);
  }

  function smallClaimsHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p("<strong>Statement of claim</strong>") +
      p(`Plaintiff: ${esc(name || "[your name]")}. Defendant: ${esc(t.seller || "[seller]")}${t.maker ? ` and ${esc(t.maker)}` : ""}.`) +
      p(`1. On ${t.boughtOn ? esc(longDate(t.boughtOn)) : "[date]"}, Plaintiff bought ${item(t)} from Defendant${t.price ? ` for ${money(t.price)}` : ""}.`) +
      p(`2. The product was defective and not fit for its ordinary purpose: ${esc(t.problem || "[defect]")}.`) +
      p(`3. Plaintiff notified Defendant${t.noticeSentOn ? ` in writing on ${esc(longDate(t.noticeSentOn))}` : ""} and asked for ${t.want ? esc(WANT[t.want].toLowerCase()) : "a repair, replacement or refund"}${t.repairs.length ? `, and asked for help ${t.repairs.length} time${t.repairs.length === 1 ? "" : "s"}` : ""}. Defendant has not made it right.`) +
      p(`4. Plaintiff asks for ${t.price ? money(t.price) : "$[amount]"} plus court costs${t.warrantyKind === "full" || t.warrantyKind === "limited" ? " and fees under 15 U.S.C. § 2310(d)" : ""}.`) +
      p("Evidence: receipt, the warranty, photos or video of the defect, repair records and letters.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "product-warranty", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
    if (t.status !== "resolved") {
      push("pwy-warranty", "Written warranty ends: ask for repairs before then", d.warrantyEnds, `${t.warrantyMonths} months from ${t.deliveredOn ? "delivery" : "purchase"}`);
      push("pwy-demand", "Seller's answer to your demand due", d.demandAnswerBy, `${t.demandDays} days from the demand`);
      push("pwy-limit", "Usual time limit for the warranty claim", d.limitBy, "4 years from delivery (UCC § 2-725); check your state");
    }
    return out;
  }

  return { WARRANTY, PAID, WANT, STATUS, WHO, read, set, addRepair, removeRepair, dates, warnings, noticeHtml, demandHtml, smallClaimsHtml, deadlineEntries, money };
});
