// Proof packet (#1124, part of #1071). When a records matter turns into a problem (a buyer short-pays, a contractor
// walks off, an insurer denies a claim), the proof is already scattered through the records. This finds every dated
// record about it by words (a name, a company, a product) and dates: money lines, journal entries, Testify notes,
// contracts, equipment log entries, sales contracts and settlements and pesticide applications. The person ticks the
// ones to use and gets a dated list in order, with money totals, as a draft or a CSV, ready for a complaint, a claim
// or a lawyer. It lists the person's own records; it doesn't say what they prove.
// Pure logic: shared with Node tests.
//   caseData.proofPacket = { title, query, from, to, picked: ["money:L1", ...] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProofPacket = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const str = v => (v == null ? "" : String(v)).trim();
  const day = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(str(v)); return m ? m[1] : ""; };
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cell = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const clip = (s, n = 240) => { const t = str(s).replace(/\s+/g, " "); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

  const KINDS = { money: "Money", journal: "Journal", testify: "Testify note", contract: "Contract", equipment: "Equipment log", sale: "Sales contract", settlement: "Settlement", pesticide: "Pesticide record", care: "Care visit", diary: "Recovery diary" };

  /** Every dated record: [{ key, kind, date, title, text, amount (signed cents, money only), words }] */
  function records(caseData) {
    const c = obj(caseData), out = [];
    const push = (kind, id, date, title, text, extra = {}) => { if (!id) return; out.push({ key: `${kind}:${id}`, kind, date: day(date), title: clip(title, 120), text: clip(text), ...extra }); };
    arr(obj(c.payments).lines).forEach((l, i) => l && push("money", l.id || `i${i}`, l.date, l.description, "", { amount: (l.kind === "deposit" ? 1 : -1) * (Math.abs(Number(l.amount)) || 0) }));
    const rest = t => (str(t).replace(/\s+/g, " ").length > 80 ? t : "");
    arr(c.journal).forEach(j => j && push("journal", j.id, j.at, clip(j.text, 80), [rest(j.text), j.where && `Where: ${j.where}`, arr(j.who).length && `Who: ${arr(j.who).join(", ")}`].filter(Boolean).join(" · ")));
    arr(c.testify).forEach(t => t && !t.archived && push("testify", t.id, t.at || t.createdAt, clip(t.text, 80), [rest(t.text), t.where && `Where: ${t.where}`, arr(t.who).length && `Who: ${arr(t.who).join(", ")}`].filter(Boolean).join(" · ")));
    arr(c.contracts).forEach(k => k && push("contract", k.id, k.signedOn || k.endsOn, k.title || "Contract", [k.party && `With ${k.party}`, k.endsOn && `ends ${k.endsOn}`].filter(Boolean).join(", ")));
    arr(c.equipment).forEach(e => e && arr(e.log).forEach(l => l && push("equipment", l.id, l.date, `${e.name || "Equipment"}: ${l.what || "note"}`, l.text, Number(l.cost) ? { amount: -Math.abs(Number(l.cost)) } : {})));
    const m = obj(c.farmMarketing), cs = arr(m.contracts);
    cs.forEach(k => k && push("sale", k.id, k.deliverFrom || k.deliverTo, `${k.commodity || "Sale"} to ${k.buyer || "buyer"}`, [k.number && `No. ${k.number}`, k.quantity && `${k.quantity} ${k.unit || ""}`, k.notes].filter(Boolean).join(", ")));
    arr(m.settlements).forEach(s => { if (!s) return; const k = cs.find(x => x && x.id === s.contractId) || {}; push("settlement", s.id, s.on, `Settlement: ${k.commodity || ""} ${k.buyer ? `from ${k.buyer}` : ""}`.trim(), [s.paidOn ? `paid ${s.paidOn}` : "not marked paid", Number(s.discounts) ? `discounts ${money(s.discounts)}` : "", s.notes].filter(Boolean).join(", "), { amount: (Number(s.gross) || 0) - (Number(s.discounts) || 0), buyer: k.buyer || "" }); });
    arr(obj(c.pesticideRecords).applications).forEach(a => a && push("pesticide", a.id, a.on, `${a.product || "Application"}${a.crop ? ` on ${a.crop}` : ""}`, [a.where, a.epaReg && `EPA ${a.epaReg}`, a.total && `total ${a.total}`, a.applicator].filter(Boolean).join(", ")));
    // The record of care and the recovery diary (#1236) go together for an injury
    arr(obj(c.careVisits).visits).forEach(v => v && push("care", v.id, v.on, `${v.provider || "Visit"}${v.what ? `: ${v.what}` : ""}`, [v.nextOn && `next ${v.nextOn}`, v.note].filter(Boolean).join(" · "), Number(v.paid) ? { amount: -Math.abs(Number(v.paid)) } : {}));
    arr(c.recoveryDiary).forEach(e => e && push("diary", e.id, e.on, `Pain ${e.pain == null || e.pain === "" ? "not rated" : `${e.pain}/10`}${e.missed ? ", missed work" : ""}`, [e.couldnt && `Couldn't: ${e.couldnt}`, e.help && `Help: ${e.help}`, e.care && `Care: ${e.care}`, e.note].filter(Boolean).join(" · ")));
    return out;
  }

  /** Comma-separated phrases; a record matches if any phrase has all its words in the record */
  function matcher(query) {
    const phrases = str(query).toLowerCase().split(/[,;\n]/).map(p => p.split(/\s+/).filter(Boolean)).filter(p => p.length);
    if (!phrases.length) return () => true;
    return r => { const hay = `${r.title} ${r.text} ${r.buyer || ""} ${KINDS[r.kind]}`.toLowerCase(); return phrases.some(p => p.every(w => hay.includes(w))); };
  }

  /** Records matching { query, from, to, kinds }, oldest first; undated records last */
  function find(caseData, { query = "", from = "", to = "", kinds = null } = {}) {
    const ok = matcher(query), f = day(from), t = day(to);
    return records(caseData)
      .filter(r => (!kinds || !kinds.length || kinds.includes(r.kind)) && ok(r))
      .filter(r => !r.date ? !f && !t : (!f || r.date >= f) && (!t || r.date <= t))
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.key.localeCompare(b.key));
  }

  function read(caseData) {
    const p = obj(obj(caseData).proofPacket);
    return { title: str(p.title), query: str(p.query), from: day(p.from), to: day(p.to), picked: arr(p.picked).map(str).filter(Boolean) };
  }
  function save(caseData, f = {}) {
    const p = read(caseData);
    for (const k of ["title", "query"]) if (k in f) p[k] = str(f[k]).slice(0, 300);
    for (const k of ["from", "to"]) if (k in f) { if (f[k] && !day(f[k])) return { error: `${k === "from" ? "From" : "To"} should be YYYY-MM-DD.` }; p[k] = day(f[k]); }
    if ("picked" in f) p.picked = [...new Set(arr(f.picked).map(str).filter(Boolean))];
    caseData.proofPacket = p;
    return { packet: p };
  }

  /** The chosen records (by key, in date order); every match when nothing is picked */
  function build(caseData, opts = {}) {
    const p = { ...read(caseData), ...opts };
    const all = records(caseData), picked = arr(p.picked);
    const rows = picked.length ? all.filter(r => picked.includes(r.key)).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")) : find(caseData, p);
    const inn = rows.filter(r => r.amount > 0).reduce((s, r) => s + r.amount, 0), out = rows.filter(r => r.amount < 0).reduce((s, r) => s - r.amount, 0);
    const dates = rows.map(r => r.date).filter(Boolean);
    return { title: p.title || (p.query ? `Records about ${p.query}` : "Records"), query: p.query, from: p.from, to: p.to, rows, moneyIn: inn, moneyOut: out, first: dates[0] || "", last: dates[dates.length - 1] || "", missingDates: rows.filter(r => !r.date).length };
  }

  function html(b, { owner = "" } = {}) {
    let h = `<h2 style="text-align:center">${esc(b.title)}</h2>`;
    if (owner) h += `<p><strong>Prepared by:</strong> ${esc(owner)}</p>`;
    h += `<p>${b.rows.length} record${b.rows.length === 1 ? "" : "s"}${b.first ? `, ${esc(b.first)} to ${esc(b.last)}` : ""}.${b.moneyIn || b.moneyOut ? ` Money in: ${money(b.moneyIn)}. Money out: ${money(b.moneyOut)}.` : ""}</p>`;
    h += `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>#</th><th>Date</th><th>Kind</th><th>Record</th><th>Amount</th></tr>${b.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.date || "no date")}</td><td>${esc(KINDS[r.kind])}</td><td><strong>${esc(r.title)}</strong>${r.text ? `<br>${esc(r.text)}` : ""}</td><td>${r.amount ? money(r.amount) : ""}</td></tr>`).join("")}</table>`;
    h += `<p style="font-size:9pt">A list of the keeper's own records, in date order. It shows what was recorded and when; it doesn't say what the records prove.</p>`;
    return h;
  }

  function csv(b) {
    return [["#", "Date", "Kind", "Record", "Details", "Amount"], ...b.rows.map((r, i) => [i + 1, r.date, KINDS[r.kind], r.title, r.text, r.amount ? (r.amount / 100).toFixed(2) : ""])].map(r => r.map(cell).join(",")).join("\n") + "\n";
  }

  function summaryText(b) {
    if (!b.rows.length) return "No records match.";
    const by = {}; b.rows.forEach(r => { by[KINDS[r.kind]] = (by[KINDS[r.kind]] || 0) + 1; });
    return `${b.rows.length} records${b.first ? ` from ${b.first} to ${b.last}` : ""} (${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(", ")})${b.moneyIn || b.moneyOut ? `; money in ${money(b.moneyIn)}, out ${money(b.moneyOut)}` : ""}.`;
  }

  return { KINDS, records, find, read, save, build, html, csv, summaryText, money };
});
