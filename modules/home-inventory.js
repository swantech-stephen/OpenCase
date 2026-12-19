// Home inventory (#1107, part of #1071): a room-by-room list of belongings (what, brand, model, serial, when bought,
// price, how many, a photo or receipt in the case) kept before anything happens, so a fire, flood or theft claim
// starts from a list instead of memory. Items marked lost can be copied into a Property claim. Shows what the user
// entered: no valuation advice. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HomeInventory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TAG = "inventory";
  const ROOMS = ["Living room", "Kitchen", "Bedroom", "Bathroom", "Garage", "Office", "Basement", "Outdoors"];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const clean = (v, n = 160) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cents = v => { if (typeof v === "number") return Number.isFinite(v) ? Math.max(0, Math.round(v * 100)) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function read(caseData) {
    const h = caseData && caseData.homeInventory && typeof caseData.homeInventory === "object" ? caseData.homeInventory : {};
    return { address: clean(h.address, 240), items: Array.isArray(h.items) ? h.items.filter(x => x && x.id) : [] };
  }
  function store(caseData) {
    if (!caseData.homeInventory || typeof caseData.homeInventory !== "object") caseData.homeInventory = {};
    if (!Array.isArray(caseData.homeInventory.items)) caseData.homeInventory.items = [];
    return caseData.homeInventory;
  }
  function set(caseData, input = {}) { const h = store(caseData); if ("address" in input) h.address = clean(input.address, 240); return { record: read(caseData) }; }

  function fields(input, base) {
    const o = { ...base };
    for (const k of ["room", "what", "brand", "model", "serial"]) if (k in input) o[k] = clean(input[k], k === "what" ? 160 : 80);
    if ("boughtOn" in input) o.boughtOn = ISO.test(String(input.boughtOn || "")) ? input.boughtOn : /^\d{4}$/.test(String(input.boughtOn || "")) ? `${input.boughtOn}-01-01` : "";
    if ("price" in input) o.price = cents(input.price);
    if ("qty" in input) o.qty = Math.max(1, Math.min(9999, Math.round(Number(input.qty) || 1)));
    if ("exhibitUid" in input) o.exhibitUid = clean(input.exhibitUid, 80);
    if ("lost" in input) o.lost = input.lost === true || input.lost === "true" || input.lost === "yes";
    if ("notes" in input) o.notes = clean(input.notes, 500);
    return o;
  }
  /** Adds an item: { room, what, brand, model, serial, boughtOn (YYYY-MM-DD or YYYY), price (dollars), qty, exhibitUid, lost } */
  function addItem(caseData, input = {}) {
    const x = fields(input, { room: "", what: "", brand: "", model: "", serial: "", boughtOn: "", price: 0, qty: 1, exhibitUid: "", lost: false, notes: "" });
    if (!x.what) return { error: "Say what the item is, like \"55-inch TV\"." };
    if (!x.room) x.room = "Other";
    const h = store(caseData), id = "HI" + (h.items.reduce((m, y) => Math.max(m, Number(String(y.id).slice(2)) || 0), 0) + 1);
    const item = { id, ...x };
    h.items.push(item);
    return { item };
  }
  function updateItem(caseData, id, patch = {}) {
    const x = read(caseData).items.find(y => y.id === id); if (!x) return { error: `No item ${id}.` };
    const next = fields(patch, x);
    if (!next.what) return { error: "The item needs a description." };
    Object.assign(x, next);
    return { item: x };
  }
  function remove(caseData, id) {
    const h = store(caseData), n = h.items.length;
    h.items = h.items.filter(y => y.id !== id);
    return h.items.length < n ? { ok: true } : { error: `No item ${id}.` };
  }

  const ageYears = (x, today = todayIso()) => x.boughtOn ? Math.max(0, Math.round((Date.parse(today) - Date.parse(x.boughtOn)) / (365.25 * 864e5) * 10) / 10) : 0;
  function summary(caseData) {
    const items = read(caseData).items, rooms = {};
    for (const x of items) { const r = rooms[x.room] || (rooms[x.room] = { count: 0, total: 0 }); r.count += x.qty; r.total += x.price * x.qty; }
    const lost = items.filter(x => x.lost);
    return { rooms, count: items.reduce((s, x) => s + x.qty, 0), total: items.reduce((s, x) => s + x.price * x.qty, 0),
      lost: lost.length, lostTotal: lost.reduce((s, x) => s + x.price * x.qty, 0), noProof: items.filter(x => !x.exhibitUid).map(x => x.id), noPrice: items.filter(x => !x.price).map(x => x.id) };
  }
  function warnings(caseData) {
    const s = summary(caseData), out = [];
    if (s.noProof.length) out.push(`${s.noProof.length} item${s.noProof.length === 1 ? " has" : "s have"} no photo or receipt (${s.noProof.slice(0, 8).join(", ")}${s.noProof.length > 8 ? "…" : ""}). A photo of the item, its serial label or the receipt helps prove it.`);
    if (s.noPrice.length) out.push(`${s.noPrice.length} item${s.noPrice.length === 1 ? " has" : "s have"} no price. An estimate of what you paid is better than none.`);
    const pricey = read(caseData).items.filter(x => x.price >= 50000 && !x.serial);
    if (pricey.length) out.push(`${pricey.map(x => x.what).slice(0, 5).join(", ")}: $500 or more with no serial number. Photograph the label.`);
    return out;
  }

  /** The inventory as a table, by room; { lostOnly } for a claim */
  function listHtml(caseData, { lostOnly = false, exhibitId = uid => uid, today = todayIso() } = {}) {
    const t = read(caseData), items = t.items.filter(x => !lostOnly || x.lost), rooms = [...new Set(items.map(x => x.room))];
    const total = items.reduce((s, x) => s + x.price * x.qty, 0);
    const row = x => `<tr><td>${esc(x.id)}</td><td>${esc(x.what)}</td><td>${esc([x.brand, x.model].filter(Boolean).join(" "))}</td><td>${esc(x.serial)}</td><td>${esc(x.boughtOn ? x.boughtOn.slice(0, 7) : "")}</td><td>${ageYears(x, today) || ""}</td><td style="text-align:right;">${x.qty}</td><td style="text-align:right;">${x.price ? money(x.price) : ""}</td><td style="text-align:right;">${x.price ? money(x.price * x.qty) : ""}</td><td>${esc(x.exhibitUid ? exhibitId(x.exhibitUid) : "")}</td></tr>`;
    const th = `<tr><th>#</th><th>Item</th><th>Brand / model</th><th>Serial</th><th>Bought</th><th>Age (yrs)</th><th>Qty</th><th>Price paid</th><th>Total</th><th>Proof</th></tr>`;
    return `<h2 style="text-align:center;">${lostOnly ? "Inventory of Items Lost" : "Home Inventory"}</h2>
      ${t.address ? `<p><strong>Property:</strong> ${esc(t.address)}</p>` : ""}<p><strong>Prepared:</strong> ${esc(today)}</p>
      ${rooms.map(r => `<h3>${esc(r)}</h3><table style="width:100%; border-collapse:collapse; font-size:10pt;" border="1" cellpadding="4">${th}${items.filter(x => x.room === r).map(row).join("")}</table>`).join("")}
      <p><strong>Total of prices paid: ${money(total)}</strong> (${items.length} line${items.length === 1 ? "" : "s"}). Prices are what was paid, as entered; replacement cost may differ.</p>`;
  }

  /** Copies lost items into a Property claim's contents list (property-claim.js), skipping ones already there by name */
  function toPropertyClaim(caseData, PropertyClaim, { today = todayIso() } = {}) {
    if (!PropertyClaim) return { error: "Property claim isn't loaded." };
    const have = new Set(PropertyClaim.read(caseData).items.map(x => x.what.toLowerCase())), added = [];
    for (const x of read(caseData).items.filter(y => y.lost)) {
      const what = [x.qty > 1 ? `${x.qty} ×` : "", x.what, [x.brand, x.model].filter(Boolean).join(" ")].filter(Boolean).join(" ").trim();
      if (have.has(what.toLowerCase())) continue;
      const r = PropertyClaim.addItem(caseData, { what, age: ageYears(x, today), cost: (x.price * x.qty) / 100 });
      if (r.item) { added.push(r.item.id); have.add(what.toLowerCase()); }
    }
    return { added };
  }

  return { TAG, ROOMS, read, set, addItem, updateItem, remove, ageYears, summary, warnings, listHtml, toPropertyClaim, money };
});
