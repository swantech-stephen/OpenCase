// Grain and livestock marketing (#1099). A farm sells under cash and forward contracts with delivery windows, stores
// grain on and off the farm, and gets settlement sheets with discounts; disputes come from short deliveries, grading and
// missing payments. Keeps contracts, deliveries (with scale tickets), settlements and storage; shows what's left to
// deliver, what's been paid and what's owed; drafts a letter about a short payment and one about a grading dispute.
// Prices are what the user's contracts say; nothing here suggests when or how to sell.
//
//   caseData.farmMarketing = { contracts: [{ id: MC1, buyer, commodity, quantity, unit, price (cents per unit), basis,
//     kind, number, deliverFrom, deliverTo, notes }], deliveries: [{ id: MD1, contractId, on, quantity, ticket, moisture,
//     grade, notes }], settlements: [{ id: MS1, contractId, on, gross (cents), discounts (cents), paidOn, notes }],
//     storage: [{ id: MB1, where, commodity, quantity, unit, receipt }] }
//
// Pure logic with no DOM code, shared by the browser (window.FarmMarketing) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FarmMarketing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const qty = n => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const seqOf = (ids, p) => `${p}${ids.reduce((m, id) => Math.max(m, Number(String(id).slice(p.length)) || 0), 0) + 1}`;

  const KINDS = { cash: "Cash sale", forward: "Forward contract", basis: "Basis contract", hta: "Hedge-to-arrive", delayed: "Delayed or deferred price", other: "Other" };
  const UNITS = { bu: "bushels", cwt: "hundredweight", lb: "pounds", ton: "tons", head: "head" };
  const TAG = "farm-marketing";

  const readC = x => ({ id: str(x.id), buyer: str(x.buyer), commodity: str(x.commodity), quantity: num(x.quantity), unit: UNITS[x.unit] ? x.unit : "bu", price: stored(x.price), basis: str(x.basis),
    kind: KINDS[x.kind] ? x.kind : "forward", number: str(x.number), deliverFrom: date(x.deliverFrom), deliverTo: date(x.deliverTo), notes: str(x.notes) });
  const readD = x => ({ id: str(x.id), contractId: str(x.contractId), on: date(x.on), quantity: num(x.quantity), ticket: str(x.ticket), moisture: str(x.moisture), grade: str(x.grade), notes: str(x.notes) });
  const readS = x => ({ id: str(x.id), contractId: str(x.contractId), on: date(x.on), gross: stored(x.gross), discounts: stored(x.discounts), paidOn: date(x.paidOn), notes: str(x.notes) });
  const readB = x => ({ id: str(x.id), where: str(x.where), commodity: str(x.commodity), quantity: num(x.quantity), unit: UNITS[x.unit] ? x.unit : "bu", receipt: str(x.receipt) });
  const list = (v, f) => (Array.isArray(v) ? v : []).filter(x => x && x.id).map(f);
  function read(caseData) {
    const t = caseData && caseData.farmMarketing && typeof caseData.farmMarketing === "object" ? caseData.farmMarketing : {};
    return { contracts: list(t.contracts, readC), deliveries: list(t.deliveries, readD), settlements: list(t.settlements, readS), storage: list(t.storage, readB) };
  }
  const save = (caseData, t) => { caseData.farmMarketing = t; return t; };
  const check = f => {
    const bd = ["on", "paidOn", "deliverFrom", "deliverTo"].find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("unit" in f && str(f.unit) && !UNITS[f.unit]) return `unit is one of ${Object.keys(UNITS).join(", ")}.`;
    if (f.deliverFrom && f.deliverTo && date(f.deliverTo) && date(f.deliverFrom) > date(f.deliverTo)) return "The delivery window ends before it starts.";
    return "";
  };
  const MONEY = ["price", "gross", "discounts"];
  const merge = (x, f, keys, reader) => { const o = { ...x }; for (const k of keys) if (k in f) o[k] = MONEY.includes(k) ? dollars(f[k]) : f[k]; return reader(o); };
  const CK = ["buyer", "commodity", "quantity", "unit", "price", "basis", "kind", "number", "deliverFrom", "deliverTo", "notes"], DK = ["on", "quantity", "ticket", "moisture", "grade", "notes"], SK = ["on", "gross", "discounts", "paidOn", "notes"];

  function addContract(caseData, f = {}) {
    if (!str(f.buyer) || !str(f.commodity)) return { error: "Enter the buyer and the commodity." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), contract = merge({ id: seqOf(t.contracts.map(x => x.id), "MC") }, f, CK, readC);
    t.contracts.push(contract); save(caseData, t); return { contract };
  }
  function updateContract(caseData, id, f = {}) {
    const t = read(caseData), i = t.contracts.findIndex(x => x.id === id); if (i < 0) return { error: `No contract ${id}.` };
    const bad = check({ deliverFrom: t.contracts[i].deliverFrom, deliverTo: t.contracts[i].deliverTo, ...f }); if (bad) return { error: bad };
    t.contracts[i] = merge(t.contracts[i], f, CK, readC); save(caseData, t); return { contract: t.contracts[i] };
  }
  function addDelivery(caseData, contractId, f = {}) {
    const t = read(caseData); if (!t.contracts.some(x => x.id === contractId)) return { error: `No contract ${contractId}.` };
    if (!num(f.quantity)) return { error: "Enter the quantity delivered (net, from the scale ticket)." };
    const bad = check(f); if (bad) return { error: bad };
    const delivery = merge({ id: seqOf(t.deliveries.map(x => x.id), "MD"), contractId }, f, DK, readD);
    t.deliveries.push(delivery); save(caseData, t); return { delivery };
  }
  function addSettlement(caseData, contractId, f = {}) {
    const t = read(caseData); if (!t.contracts.some(x => x.id === contractId)) return { error: `No contract ${contractId}.` };
    if (!dollars(f.gross)) return { error: "Enter the gross amount from the settlement sheet." };
    const bad = check(f); if (bad) return { error: bad };
    const settlement = merge({ id: seqOf(t.settlements.map(x => x.id), "MS"), contractId }, f, SK, readS);
    t.settlements.push(settlement); save(caseData, t); return { settlement };
  }
  function updateSettlement(caseData, id, f = {}) {
    const t = read(caseData), i = t.settlements.findIndex(x => x.id === id); if (i < 0) return { error: `No settlement ${id}.` };
    const bad = check(f); if (bad) return { error: bad };
    t.settlements[i] = merge(t.settlements[i], f, SK, readS); save(caseData, t); return { settlement: t.settlements[i] };
  }
  function addStorage(caseData, f = {}) {
    if (!str(f.where) || !num(f.quantity)) return { error: "Enter where it's stored and how much." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), bin = readB({ id: seqOf(t.storage.map(x => x.id), "MB"), ...f }); t.storage.push(bin); save(caseData, t); return { storage: bin };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = JSON.stringify(t);
    t.contracts = t.contracts.filter(x => x.id !== id);
    const gone = new Set(read(caseData).contracts.filter(x => x.id === id).map(x => x.id));
    for (const k of ["deliveries", "settlements"]) t[k] = t[k].filter(x => x.id !== id && !gone.has(x.contractId));
    t.storage = t.storage.filter(x => x.id !== id);
    if (JSON.stringify(t) === n) return { error: `Nothing called ${id}.` };
    save(caseData, t); return { removed: id };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = {};
    for (const c of t.contracts) {
      const dels = t.deliveries.filter(d => d.contractId === c.id), sets = t.settlements.filter(s => s.contractId === c.id);
      const delivered = Math.round(dels.reduce((s, d) => s + d.quantity, 0) * 100) / 100, remaining = Math.max(0, Math.round((c.quantity - delivered) * 100) / 100);
      const value = c.price ? Math.round(c.price * delivered) : 0, net = sets.reduce((s, x) => s + x.gross - x.discounts, 0), paid = sets.filter(x => x.paidOn).reduce((s, x) => s + x.gross - x.discounts, 0);
      out[c.id] = { delivered, remaining, value, settled: net, paid, unpaid: sets.filter(x => !x.paidOn).map(x => x.id),
        owed: value ? Math.max(0, value - sets.reduce((s, x) => s + x.gross, 0)) : 0, discounts: sets.reduce((s, x) => s + x.discounts, 0),
        late: !!c.deliverTo && c.deliverTo < today && remaining > 0, dueSoon: !!c.deliverTo && c.deliverTo >= today && c.deliverTo <= addDays(today, 30) && remaining > 0,
        over: c.quantity && delivered > c.quantity ? Math.round((delivered - c.quantity) * 100) / 100 : 0 };
    }
    return out;
  }
  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    for (const c of t.contracts) {
      const a = A[c.id], u = UNITS[c.unit], name = `${c.buyer} ${c.commodity}${c.number ? ` (${c.number})` : ""}`;
      if (a.late) out.push(`${name}: ${qty(a.remaining)} ${u} were due by ${c.deliverTo} and haven't been delivered. Talk to the buyer about rolling or settling it before they charge a cancellation fee; get any change in writing.`);
      else if (a.dueSoon) out.push(`${name}: ${qty(a.remaining)} ${u} left to deliver by ${c.deliverTo}.`);
      if (a.over) out.push(`${name}: ${qty(a.over)} ${u} delivered over the contract; ask how the extra is priced.`);
      if (a.owed) out.push(`${name}: ${qty(a.delivered)} ${u} at the contract price come to ${money(a.value)}, but settlements total ${money(a.value - a.owed)} before discounts. Ask the buyer for the missing settlement.`);
      for (const s of t.settlements.filter(x => x.contractId === c.id)) {
        if (s.gross && s.discounts > s.gross * 0.05) out.push(`${name}: settlement ${s.on || s.id} took ${money(s.discounts)} in discounts (${Math.round((s.discounts / s.gross) * 100)}% of gross). Compare the moisture and grade on the scale tickets.`);
        if (!s.paidOn && s.on && s.on < addDays(today, -30)) out.push(`${name}: settlement ${s.on} for ${money(s.gross - s.discounts)} isn't marked paid after 30 days.`);
      }
      if (!t.deliveries.some(d => d.contractId === c.id && d.ticket) && t.deliveries.some(d => d.contractId === c.id)) out.push(`${name}: note the scale ticket numbers and keep the tickets; they prove each load.`);
    }
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[farm, address, phone]`);
  function shortPaymentHtml(caseData, contractId, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), c = t.contracts.find(x => x.id === contractId); if (!c) return "";
    const a = analysis(caseData, { today })[c.id], dels = t.deliveries.filter(d => d.contractId === c.id);
    return p(longDate(today)) + p(`To: ${esc(c.buyer)}`) + p(`Re: ${esc(KINDS[c.kind])}${c.number ? ` ${esc(c.number)}` : ""}, ${esc(c.commodity)}`)
      + p(`Under this contract I delivered ${qty(a.delivered)} ${UNITS[c.unit]}${c.price ? ` at ${money(c.price)} per ${c.unit === "head" ? "head" : c.unit}` : ""}:`)
      + `<ul>${dels.map(d => `<li>${esc(d.on) || "[date]"}: ${qty(d.quantity)} ${UNITS[c.unit]}${d.ticket ? `, ticket ${esc(d.ticket)}` : ""}</li>`).join("")}</ul>`
      + p(`${a.value ? `That comes to ${money(a.value)} before discounts. ` : ""}I have received ${money(a.paid)}.${a.owed ? ` That leaves ${money(a.owed)} unpaid, before any discounts shown on settlement sheets.` : ""}`)
      + p("Please pay the balance or send the settlement sheets and a written explanation of every deduction within 14 days.") + sign(name);
  }
  function gradingHtml(caseData, deliveryId, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), d = t.deliveries.find(x => x.id === deliveryId); if (!d) return "";
    const c = t.contracts.find(x => x.id === d.contractId) || {};
    return p(longDate(today)) + p(`To: ${esc(c.buyer) || "[buyer]"}`) + p(`Re: load delivered ${longDate(d.on) || "[date]"}${d.ticket ? `, scale ticket ${esc(d.ticket)}` : ""}${c.number ? `, contract ${esc(c.number)}` : ""}`)
      + p(`I disagree with the grade and discounts on this load of ${esc(c.commodity) || "grain"} (${qty(d.quantity)} ${UNITS[c.unit] || "bushels"}${d.moisture ? `, moisture shown ${esc(d.moisture)}` : ""}${d.grade ? `, grade shown ${esc(d.grade)}` : ""}).`)
      + p("Please keep the sample from this load and tell me how I can have it officially graded. Please also send the grading sheet and the discount schedule that was applied.") + sign(name);
  }
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return t.contracts.filter(c => c.deliverTo && c.deliverTo >= today && A[c.id].remaining > 0).map(c => ({ type: "deadline", kind: "farm-marketing", id: `mk-deliver-${c.id}`, title: `Deliver ${qty(A[c.id].remaining)} ${UNITS[c.unit]} ${c.commodity} to ${c.buyer}`, due: c.deliverTo, servedOn: "", method: "", count: 1, done: false, rule: "End of the delivery window in the contract", steps: ["Keep every scale ticket."] }));
  }

  return { KINDS, UNITS, TAG, read, addContract, updateContract, addDelivery, addSettlement, updateSettlement, addStorage, remove, analysis, warnings, shortPaymentHtml, gradingHtml, deadlineEntries, money };
});
