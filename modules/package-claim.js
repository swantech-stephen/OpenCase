// Lost or damaged package claim (#1018): carriers (USPS, UPS, FedEx, DHL, Amazon delivery and regional couriers) and
// sellers point at each other when a package is lost, left at the wrong place or arrives broken. Keeps each shipment
// S1.. (carrier, tracking number, seller, item, value and declared value, ship, expected and delivery-scan dates, the
// problem and when it was noticed, the seller's answer, the claim and its answer), documents (exhibits), and flags
// claims near the carrier's typical filing window, claims filed too early to be accepted, missing proof of value, value
// above the coverage and a seller refusing a refund for an item never received. Drafts a carrier claim, a seller
// refund request and a card dispute.
//
//   caseData.packageClaim = { payWith, shipments: [{ id, carrier, tracking, seller, item, value, insured, shippedOn,
//     expectedOn, deliveredOn, problem, noticedOn, proof, sellerOn, sellerAnswer, claimOn, claimNo, status, paid }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.PackageClaim) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PackageClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  // Typical claim windows. from: the date they count from; earliest: days before a lost-package claim is accepted.
  const CARRIERS = {
    usps: { label: "USPS", from: "shippedOn", days: 60, earliest: 15, cover: 0, note: "60 days from the mailing date; a lost-package claim usually opens 15 days after mailing (7 for Priority Mail Express)" },
    ups: { label: "UPS", from: "expectedOn", days: 60, earliest: 0, cover: 10000, note: "60 days from the scheduled delivery date; $100 coverage unless more was declared" },
    fedex: { label: "FedEx", from: "expectedOn", days: 60, earliest: 0, cover: 10000, note: "60 days from delivery or the scheduled delivery date; $100 coverage unless more was declared" },
    dhl: { label: "DHL", from: "expectedOn", days: 30, earliest: 0, cover: 0, note: "30 days from delivery or the expected delivery date" },
    amazon: { label: "Amazon delivery", from: "expectedOn", days: 90, earliest: 0, cover: 0, note: "A-to-z Guarantee: 90 days from the latest estimated delivery date" },
    other: { label: "Other carrier", from: "expectedOn", days: 0, earliest: 0, cover: 0, note: "check the carrier's terms for its claim window" },
  };
  const PROBLEMS = { lost: "Lost in transit", misdelivered: "Delivered, not received", damaged: "Arrived damaged", missing: "Contents missing", late: "Late (guaranteed service)" };
  const SELLER = { "": "Not asked yet", waiting: "Waiting", refunded: "Refunded or replaced", carrier: "Told me to file with the carrier", refused: "Refused" };
  const STATUS = { open: "Open", paid: "Claim paid", denied: "Claim denied", resolved: "Resolved" };
  const PAY_WITH = { credit: "Credit card", debit: "Debit card", other: "Other" };
  const NEAR = 10, REPLY_DAYS = 30;
  const TAG = "package-claim";
  const FIELDS = ["carrier", "tracking", "seller", "item", "shippedOn", "expectedOn", "deliveredOn", "problem", "noticedOn", "sellerOn", "sellerAnswer", "claimOn", "claimNo", "status"];
  const DATES = ["shippedOn", "expectedOn", "deliveredOn", "noticedOn", "sellerOn", "claimOn"];

  function read(caseData) {
    const t = caseData && caseData.packageClaim && typeof caseData.packageClaim === "object" ? caseData.packageClaim : {};
    return { payWith: PAY_WITH[t.payWith] ? t.payWith : "",
      shipments: (Array.isArray(t.shipments) ? t.shipments : []).filter(x => x && x.id).map(x => ({ id: str(x.id), carrier: CARRIERS[x.carrier] ? x.carrier : "other", tracking: str(x.tracking),
        seller: str(x.seller), item: str(x.item), value: stored(x.value), insured: stored(x.insured), shippedOn: date(x.shippedOn), expectedOn: date(x.expectedOn), deliveredOn: date(x.deliveredOn),
        problem: PROBLEMS[x.problem] ? x.problem : "", noticedOn: date(x.noticedOn), proof: x.proof === true, sellerOn: date(x.sellerOn), sellerAnswer: SELLER[x.sellerAnswer] ? x.sellerAnswer : "",
        claimOn: date(x.claimOn), claimNo: str(x.claimNo), status: STATUS[x.status] ? x.status : "open", paid: stored(x.paid) })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.packageClaim = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("payWith" in f && str(f.payWith) && !PAY_WITH[f.payWith]) return { error: `payWith is one of ${Object.keys(PAY_WITH).join(", ")}.` };
    if ("payWith" in f) t.payWith = str(f.payWith);
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("carrier" in f && str(f.carrier) && !CARRIERS[f.carrier]) return `carrier is one of ${Object.keys(CARRIERS).join(", ")}.`;
    if ("problem" in f && str(f.problem) && !PROBLEMS[f.problem]) return `problem is one of ${Object.keys(PROBLEMS).join(", ")}.`;
    if ("sellerAnswer" in f && str(f.sellerAnswer) && !SELLER[f.sellerAnswer]) return `sellerAnswer is one of ${Object.keys(SELLER).filter(Boolean).join(", ")}.`;
    if ("status" in f && str(f.status) && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    return "";
  }
  function apply(x, f) {
    for (const k of FIELDS) if (k in f) x[k] = str(f[k]) || (k === "status" ? "open" : k === "carrier" ? "other" : "");
    for (const k of ["value", "insured", "paid"]) if (k in f) x[k] = dollars(f[k]);
    if ("proof" in f) x.proof = f.proof === true || f.proof === "true" || f.proof === "yes";
  }
  function addShipment(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.tracking) && !str(f.seller) && !str(f.item)) return { error: "Enter the tracking number, the seller or the item." };
    const t = read(caseData), x = { id: `S${t.shipments.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, carrier: "usps", tracking: "", seller: "", item: "", value: 0, insured: 0,
      shippedOn: "", expectedOn: "", deliveredOn: "", problem: "", noticedOn: "", proof: false, sellerOn: "", sellerAnswer: "", claimOn: "", claimNo: "", status: "open", paid: 0 };
    apply(x, f); t.shipments.push(x); save(caseData, t); return { item: x };
  }
  function updateShipment(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.shipments.find(y => y.id === id); if (!x) return { error: `No shipment ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removeShipment(caseData, id) {
    const t = read(caseData), n = t.shipments.length;
    t.shipments = t.shipments.filter(y => y.id !== id);
    if (t.shipments.length === n) return { error: `No shipment ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** The claim window for a shipment: { opens, closes } (closes is "" when unknown) */
  function window_(x) {
    const c = CARRIERS[x.carrier], base = x[c.from] || x.expectedOn || x.shippedOn;
    const closes = c.days && base ? addDays(base, c.days) : "";
    const opens = c.earliest && x.shippedOn && x.problem === "lost" ? addDays(x.shippedOn, c.earliest) : "";
    return { opens, closes };
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.shipments.map(x => {
      const c = CARRIERS[x.carrier], w = window_(x), open = x.status === "open" && !!x.problem, filed = !!x.claimOn;
      const notReceived = ["lost", "misdelivered"].includes(x.problem);
      return { id: x.id, opens: w.opens, closes: w.closes,
        near: open && !filed && !!w.closes && today <= w.closes && today >= addDays(w.closes, -NEAR),
        missed: open && !filed && !!w.closes && today > w.closes,
        tooEarly: open && !filed && !!w.opens && today < w.opens,
        noProof: open && !x.proof,
        overCover: open && !!c.cover && x.value > Math.max(c.cover, x.insured),
        sellerRefused: open && notReceived && ["refused", "carrier"].includes(x.sellerAnswer),
        replyBy: filed ? addDays(x.claimOn, REPLY_DAYS) : "", overdue: open && filed && today > addDays(x.claimOn, REPLY_DAYS),
        owed: open ? Math.max(0, x.value - x.paid) : 0 };
    });
    const ids = k => rows.filter(r => r[k]).map(r => r.id);
    return { rows, near: ids("near"), missed: ids("missed"), tooEarly: ids("tooEarly"), noProof: ids("noProof"), overCover: ids("overCover"), sellerRefused: ids("sellerRefused"), overdue: ids("overdue"),
      noSeller: t.shipments.filter(x => x.status === "open" && x.problem && x.seller && !x.sellerOn).map(x => x.id), owed: rows.reduce((s, r) => s + r.owed, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], row = id => A.rows.find(r => r.id === id);
    if (!t.shipments.length) out.push("Add each shipment: carrier, tracking number, seller, item and value, and the ship and expected delivery dates; then what went wrong.");
    for (const id of A.near) out.push(`${id}: the carrier's claim window typically closes ${longDate(row(id).closes)}. File the claim now.`);
    for (const id of A.missed) out.push(`${id}: the carrier's typical claim window closed ${longDate(row(id).closes)}. File anyway and ask the seller, and your card issuer if you paid by card.`);
    for (const id of A.tooEarly) out.push(`${id}: a lost-package claim usually can't be filed before ${longDate(row(id).opens)}. Ask the carrier for a package search meanwhile.`);
    if (A.noProof.length) out.push(`${A.noProof.join(", ")}: keep proof of value (receipt, invoice or order page) and photos of the box, label and item. Keep the packaging if it arrived damaged.`);
    if (A.overCover.length) out.push(`${A.overCover.join(", ")}: the value is above the carrier's coverage. The carrier usually pays only up to the declared value; ask the seller for the rest.`);
    if (A.noSeller.length) out.push(`${A.noSeller.join(", ")}: ask the seller too. Many sellers refund or replace items lost or damaged in shipping, and only the shipper can file with some carriers.`);
    if (A.sellerRefused.length) out.push(`${A.sellerRefused.join(", ")}: the seller won't refund an item you never received.${t.payWith === "credit" ? " A credit card dispute for goods not received is usually allowed within 60 days of the statement." : t.payWith === "debit" ? " Ask your bank about a dispute for goods not received." : ""}`);
    if (A.overdue.length) out.push(`${A.overdue.join(", ")}: no answer ${REPLY_DAYS} days after the claim. Follow up in writing with the claim number.`);
    out.push("Claim windows here are typical; check the carrier's current terms for your service.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  function line(x) {
    return `${esc(CARRIERS[x.carrier].label)}${x.tracking ? ` tracking ${esc(x.tracking)}` : ""}${x.item ? `: ${esc(x.item)}` : ""}${x.seller ? ` from ${esc(x.seller)}` : ""}${x.value ? `, value ${money(x.value)}` : ""}${x.shippedOn ? `; shipped ${longDate(x.shippedOn)}` : ""}${x.expectedOn ? `; expected ${longDate(x.expectedOn)}` : ""}${x.deliveredOn ? `; scanned delivered ${longDate(x.deliveredOn)}` : ""}${x.problem ? `; ${esc(PROBLEMS[x.problem].toLowerCase())}${x.noticedOn ? ` (noticed ${longDate(x.noticedOn)})` : ""}` : ""}`;
  }
  const pick = (t, id) => t.shipments.filter(x => (id ? x.id === id : x.status === "open" && x.problem));
  function carrierHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id), carrier = [...new Set(list.map(x => CARRIERS[x.carrier].label))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(carrier) || "[carrier]"}, claims`) + p(`Re: Claim for ${list.some(x => x.problem === "damaged" || x.problem === "missing") ? "damaged or incomplete" : "lost"} shipment${list.length === 1 ? "" : "s"}`)
      + ul(list.length ? list.map(x => `${line(x)}${x.claimNo ? `; claim ${esc(x.claimNo)}` : ""}`) : ["[shipment]"])
      + p("Proof of value and photos are attached. Please pay this claim, or tell me in writing what else you need and the date of your decision.") + sign(name);
  }
  function sellerHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id), seller = [...new Set(list.map(x => x.seller).filter(Boolean))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(seller) || "[seller]"}, customer service`) + p("Re: Order not received or arrived damaged")
      + ul(list.length ? list.map(line) : ["[order]"])
      + p("I did not receive what I paid for. Please refund or replace it, and file any claim with your carrier yourself, since you are the shipper. Please answer in writing within 14 days.") + sign(name);
  }
  function cardHtml(caseData, { id = "", name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = pick(t, id);
    return p(longDate(today)) + p(`To: ${t.payWith === "debit" ? "Bank" : "Card issuer"}, disputes`) + p("Re: Dispute: goods not received or not as described")
      + ul(list.length ? list.map(x => `${line(x)}${x.sellerOn ? `; asked the seller ${longDate(x.sellerOn)}${x.sellerAnswer ? ` (${esc(SELLER[x.sellerAnswer].toLowerCase())})` : ""}` : ""}`) : ["[charge]"])
      + p("I asked the seller to fix this and it has not. Please reverse the charge and investigate.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    for (const x of t.shipments) {
      const r = A.rows.find(y => y.id === x.id);
      if (x.status !== "open" || !x.problem) continue;
      if (!x.claimOn && r.closes) out.push({ id: `pkg-${x.id}-claim`, type: "deadline", kind: "package-claim", title: `File ${CARRIERS[x.carrier].label} claim${x.tracking ? ` for ${x.tracking}` : ""}`, due: r.closes, rule: CARRIERS[x.carrier].note, steps: ["File the claim with proof of value and photos."], servedOn: x.shippedOn || x.expectedOn, method: "", count: 1, done: false });
      if (x.claimOn) out.push({ id: `pkg-${x.id}-reply`, type: "deadline", kind: "package-claim", title: `${CARRIERS[x.carrier].label} claim answer expected`, due: r.replyBy, rule: `${REPLY_DAYS} days after the claim`, steps: ["Follow up with the claim number; ask the seller or your card issuer."], servedOn: x.claimOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { CARRIERS, PROBLEMS, SELLER, STATUS, PAY_WITH, TAG, read, set, addShipment, updateShipment, removeShipment, attachDocs, claimWindow: window_, analysis, warnings, carrierHtml, sellerHtml, cardHtml, deadlineEntries, money };
});
