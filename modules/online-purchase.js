// Online marketplace purchase (#911). Bought on eBay, Amazon, Etsy, Facebook Marketplace, OfferUp, Mercari or through
// PayPal, and the item never came, wasn't as described, was damaged or fake, or the seller vanished. Each platform has its
// own buyer protection with a short window to open a claim, and a card dispute has its own; this shows both side by side
// with the latest safe day for each. The windows are the platforms' published terms as of 2026 and change: check the
// platform's current terms. Kept as:
//
//   caseData.onlinePurchase = { platform, item, orderId, seller, price (cents), paidBy: card|paypal|platform|bank|other|"", orderedOn, expectedOn,
//     deliveredOn, problem: notreceived|notasdescribed|damaged|counterfeit|sellergone|other, claimOpenedOn, claimNumber, disputeFiledOn, notes,
//     events: [{ id, date, kind: message|claim|call|email|other, who, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.OnlinePurchase) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OnlinePurchase = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  // from: which date the window counts from (the first one present); days: the window. null days = no platform program.
  const PLATFORMS = {
    ebay: { label: "eBay", program: "eBay Money Back Guarantee", days: 30, from: ["deliveredOn", "expectedOn"], how: "Open a request in My eBay (Purchases, then \"Return this item\" or \"I didn't receive it\"); if the seller doesn't fix it in 3 business days, ask eBay to step in." },
    amazon: { label: "Amazon (third-party seller)", program: "Amazon A-to-z Guarantee", days: 90, from: ["expectedOn", "orderedOn"], how: "Contact the seller from Your Orders first; after 48 hours, file an A-to-z Guarantee claim from the same order." },
    etsy: { label: "Etsy", program: "Etsy Purchase Protection", days: 100, from: ["orderedOn"], how: "Message the seller from the order (\"Help with order\"); if it isn't solved in 48 hours, open a case with Etsy." },
    paypal: { label: "PayPal", program: "PayPal Purchase Protection", days: 180, from: ["orderedOn"], how: "Open a dispute in the Resolution Center; escalate it to a claim within 20 days if the seller doesn't fix it." },
    facebook: { label: "Facebook Marketplace", program: "", days: null, from: [], how: "Local pickup and payments outside Facebook generally have no Facebook purchase protection. Report the seller, keep the listing and messages, and use your payment method's dispute process." },
    offerup: { label: "OfferUp", program: "OfferUp Buyer Protection (shipped items paid in the app)", days: 2, from: ["deliveredOn"], how: "Report a problem from the item's page in the app within 2 days of delivery for shipped items paid in the app. Local cash sales aren't covered." },
    mercari: { label: "Mercari", program: "Mercari buyer protection", days: 3, from: ["deliveredOn"], how: "Don't rate the seller yet. Report a problem from the transaction page within 3 days of delivery." },
    other: { label: "Another site or seller", program: "", days: null, from: [], how: "Look for the site's buyer protection or dispute page, and use your payment method's dispute process." }
  };
  const PAID = { card: "Credit or debit card", paypal: "PayPal", platform: "Paid through the site's checkout", bank: "Zelle, Venmo, Cash App or a bank transfer", other: "Cash or other" };
  const PROBLEM = { notreceived: "The item never came", notasdescribed: "Not as described", damaged: "Arrived damaged or not working", counterfeit: "Fake or counterfeit", sellergone: "The seller vanished or the account was closed", other: "Something else" };
  const EVENT = { message: "Message to the seller", claim: "Claim or case update", call: "Call", email: "Email", other: "Other" };
  const CARD_DISPUTE_DAYS = 60;
  const DATES = ["orderedOn", "expectedOn", "deliveredOn", "claimOpenedOn", "disputeFiledOn"];
  const TEXT = ["item", "orderId", "seller", "claimNumber", "notes"];

  function read(caseData) {
    const t = caseData && caseData.onlinePurchase && typeof caseData.onlinePurchase === "object" ? caseData.onlinePurchase : {};
    const out = { platform: PLATFORMS[t.platform] ? t.platform : "", price: amount(t.price), paidBy: PAID[t.paidBy] ? t.paidBy : "", problem: PROBLEM[t.problem] ? t.problem : "",
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), kind: EVENT[x.kind] ? x.kind : "other", who: str(x.who), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.onlinePurchase = t; return t; };

  /** Price in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("platform" in f && str(f.platform) && !PLATFORMS[f.platform]) return { error: `platform is one of: ${Object.keys(PLATFORMS).join(", ")}.` };
    if ("paidBy" in f && str(f.paidBy) && !PAID[f.paidBy]) return { error: `paidBy is one of: ${Object.keys(PAID).join(", ")}.` };
    if ("problem" in f && str(f.problem) && !PROBLEM[f.problem]) return { error: `problem is one of: ${Object.keys(PROBLEM).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["platform", "paidBy", "problem"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("price" in f) t.price = dollars(f.price);
    return { record: save(caseData, t) };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.kind) && !EVENT[f.kind]) return { error: `kind is one of: ${Object.keys(EVENT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), kind: str(f.kind) || "message", who: str(f.who), said: str(f.said) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  function removeEvent(caseData, rid) {
    const t = read(caseData), n = t.events.length;
    t.events = t.events.filter(x => x.id !== rid);
    if (t.events.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** The platform claim window and the card dispute window, each with the latest safe day and the days left */
  function windows(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [], left = d => Math.round((ms(d) - ms(today)) / 86400000);
    const P = PLATFORMS[t.platform];
    if (P && P.days) {
      const fromKey = P.from.find(k => t[k]);
      out.push({ key: "platform", label: P.program, by: fromKey ? addDays(t[fromKey], P.days) : "", rule: `${P.days} days from the ${fromKey ? { orderedOn: "order", expectedOn: "latest expected delivery", deliveredOn: "delivery" }[fromKey] : P.from.map(k => ({ orderedOn: "order", expectedOn: "latest expected delivery", deliveredOn: "delivery" }[k])).join(" or ")} date`, done: !!t.claimOpenedOn });
    }
    if (t.paidBy === "card") out.push({ key: "card", label: "Card dispute", by: t.orderedOn ? addDays(t.orderedOn, CARD_DISPUTE_DAYS) : "", rule: `${CARD_DISPUTE_DAYS} days after the statement with the charge (counted from the order date to be safe)`, done: !!t.disputeFiledOn });
    if (t.paidBy === "paypal" && t.platform !== "paypal") out.push({ key: "paypal", label: PLATFORMS.paypal.program, by: t.orderedOn ? addDays(t.orderedOn, PLATFORMS.paypal.days) : "", rule: `${PLATFORMS.paypal.days} days from payment`, done: !!t.disputeFiledOn });
    return out.map(w => ({ ...w, daysLeft: w.by ? left(w.by) : null }));
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), P = PLATFORMS[t.platform], out = [];
    if (!t.platform) out.push("Choose where you bought it.");
    if (!t.problem) out.push("Choose what went wrong.");
    windows(caseData, { today }).forEach(w => {
      if (!w.by) out.push(`Add the ${w.key === "platform" ? "dates" : "order date"} to see the ${w.label} deadline.`);
      else if (w.done) return;
      else if (w.daysLeft < 0) out.push(`The ${w.label} window ended ${w.by}. Ask anyway; then use another route (card, small claims).`);
      else if (w.daysLeft <= 7) out.push(`Only ${w.daysLeft} day${w.daysLeft === 1 ? "" : "s"} left for the ${w.label} (by ${w.by}).`);
    });
    if (P) out.push(P.how);
    if (P && P.days) out.push("Platforms change these windows: check the current terms on the site.");
    if (t.paidBy === "bank") out.push("Zelle, Venmo, Cash App and bank transfers to a stranger usually aren't covered by buyer protection. Report it to your bank right away anyway, and see Scam or fraud loss.");
    if (t.problem === "counterfeit") out.push("Don't send a fake item back unless the platform tells you to; the platform may ask you to destroy it or keep it as proof. Take photos of labels and serial numbers.");
    if (t.problem === "notasdescribed" || t.problem === "damaged") out.push("Before returning anything, save the listing (screenshot or Save the page) and take photos and video of the item and the packaging.");
    if (t.problem === "notreceived") out.push("Check the tracking number: a delivered status with no package is a different claim than no tracking at all. Check with neighbors and the carrier.");
    out.push("Don't settle off the platform or accept a refund outside it: it can end your claim and protection.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}`);
  const orderLine = t => `${esc(t.item) || "[item]"}${t.orderId ? `, order ${esc(t.orderId)}` : ""}${t.orderedOn ? `, ordered ${longDate(t.orderedOn)}` : ""}${t.price ? `, ${money(t.price)}` : ""}`;
  const history = t => (t.events.length ? `${p("What has happened so far:")}<ul>${t.events.map(x => `<li>${longDate(x.date)}, ${EVENT[x.kind].toLowerCase()}${x.who ? ` (${esc(x.who)})` : ""}${x.said ? `: ${esc(x.said)}` : ""}</li>`).join("")}</ul>` : "");
  const want = t => (t.problem === "notreceived" || t.problem === "sellergone" ? "a full refund" : "a full refund, including shipping, with a prepaid return label if a return is needed");

  function sellerHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p(`Hello${t.seller ? ` ${esc(t.seller)}` : ""},`)
      + p(`About ${orderLine(t)}: ${esc(PROBLEM[t.problem] || "there is a problem with my order").toLowerCase()}.${t.expectedOn && t.problem === "notreceived" ? ` It was expected by ${longDate(t.expectedOn)}.` : ""}`)
      + p(`Please send ${want(t)} within 3 days. If I don't hear back, I'll open a claim with ${esc((PLATFORMS[t.platform] || {}).program || "the platform")} and my payment provider.`)
      + p(`Thank you,<br>${esc(name) || "[Your name]"}`);
  }
  function claimHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), P = PLATFORMS[t.platform] || PLATFORMS.other;
    return p(`<strong>Claim statement${P.program ? ` for the ${esc(P.program)}` : ""}</strong>`)
      + `<ul><li>Buyer: ${esc(name) || "[your name]"}</li><li>Seller: ${esc(t.seller) || "[seller]"}</li><li>Order: ${orderLine(t)}</li>${t.expectedOn ? `<li>Expected delivery: ${longDate(t.expectedOn)}</li>` : ""}${t.deliveredOn ? `<li>Delivered: ${longDate(t.deliveredOn)}</li>` : ""}<li>Problem: ${esc(PROBLEM[t.problem] || "[what went wrong]")}</li></ul>`
      + history(t) + p(`I ask for ${want(t)}. Photos, the listing and my messages with the seller are attached.`);
  }
  function cardHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return `${p(longDate(todayIso()))}${p("[Card issuer]<br>[Address for billing disputes]")}${p("Re: Billing error dispute, account ending [last 4 digits]")}`
      + p("To the card issuer:")
      + p(`I dispute the charge of ${t.price ? money(t.price) : "[amount]"} to ${esc(t.seller) || "[seller]"}${t.platform ? ` on ${esc(PLATFORMS[t.platform].label)}` : ""}${t.orderedOn ? ` on ${longDate(t.orderedOn)}` : ""} for ${esc(t.item) || "[item]"}${t.orderId ? ` (order ${esc(t.orderId)})` : ""}.`)
      + p(t.problem === "notreceived" || t.problem === "sellergone" ? "The goods were not delivered." : `The goods were not as agreed: ${esc(PROBLEM[t.problem] || "[problem]").toLowerCase()}.`)
      + history(t) + p("I tried to resolve this with the seller first. Under the Fair Credit Billing Act (15 U.S.C. § 1666), please investigate and credit my account. Copies of the listing, the order and my messages are enclosed.")
      + p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.onlinePurchase) return [];
    const t = read(caseData), out = [];
    windows(caseData, { today }).forEach(w => { if (w.by && !w.done && w.by >= today) out.push({ id: `mkp-${w.key}`, type: "filing", kind: "online-purchase", title: `${w.label}${t.item ? `: ${t.item}` : ""}`, due: w.by, rule: w.rule, steps: ["Open the claim or dispute before this date."], servedOn: "", method: "", count: 1, done: false }); });
    return out;
  }

  return { PLATFORMS, PAID, PROBLEM, EVENT, read, set, addEvent, removeEvent, windows, warnings, sellerHtml, claimHtml, cardHtml, deadlineEntries, money };
});
