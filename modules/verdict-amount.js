// Verdict too high or too low: remittitur and additur (#747). After a verdict, a party can ask the court to reduce an
// excessive award (remittitur) or increase an inadequate one (additur), with a new trial as the alternative if the
// other side won't accept the new amount. Federal courts can order remittitur (Hetzel v. Prince William County, 523
// U.S. 208 (1998)) but not additur in a jury case (Dimick v. Schiedt, 293 U.S. 474 (1935)). Georgia allows both
// (O.C.G.A. § 51-12-12) and caps most punitive damages at $250,000 (O.C.G.A. § 51-12-5.1(g)). The motion is filed with
// the motion for new trial, on its deadline. This compares what the jury awarded by category with what the evidence
// supported (from the damages table), works out the amount to ask for, drafts the motion and adds it as a ground to
// the motion for new trial (reconsideration.js). Pure logic shared with the tests; the window is open-verdict-amount.js.
//   caseData.verdictAmount = { verdictOn, judgmentOn, lines: [{ id "V1", label, awarded, proved, cites }], punitive,
//     punitiveUncapped, filedOn, ruling, response }   (amounts in cents; proved null when the evidence has no figure)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VerdictAmount = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (n, g) => { try { return isNode ? require(`./${n}`) : self[g]; } catch { return null; } };
  const damages = () => mod("damages", "Damages");
  const side = () => mod("party-side", "PartySide");
  const recon = () => mod("reconsideration", "Reconsideration");
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const cents = v => { if (v == null || v === "") return null; if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null; const D = damages(); return D ? D.parseAmount(v) : null; };
  const money = c => `$${(Math.round(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const GA_PUNITIVE_CAP = 25000000;

  const RULINGS = { "": "No ruling yet", ordered: "Ordered (new amount or a new trial)", denied: "Denied" };
  const RESPONSES = { "": "Not decided", accepted: "Accepted the new amount", rejected: "Rejected it: new trial" };

  const raw = c => (c && c.verdictAmount && typeof c.verdictAmount === "object" ? c.verdictAmount : {});
  const cleanLine = l => ({ id: str(l.id), label: str(l.label).slice(0, 200), awarded: cents(l.awarded) || 0, proved: cents(l.proved), cites: str(l.cites).slice(0, 500) });
  /** Read-only, normalized. */
  function state(caseData) {
    const r = raw(caseData);
    return { verdictOn: iso(r.verdictOn), judgmentOn: iso(r.judgmentOn), lines: (Array.isArray(r.lines) ? r.lines : []).filter(l => l && l.id).map(cleanLine),
      punitive: cents(r.punitive) || 0, punitiveUncapped: !!r.punitiveUncapped, filedOn: iso(r.filedOn),
      ruling: RULINGS[r.ruling] != null ? str(r.ruling) : "", response: RESPONSES[r.response] != null ? str(r.response) : "" };
  }
  const save = (caseData, st) => { caseData.verdictAmount = st; return st; };
  function set(caseData, fields = {}) {
    const st = state(caseData);
    for (const k of ["verdictOn", "judgmentOn", "filedOn"]) if (k in fields) st[k] = iso(fields[k]);
    if ("punitive" in fields) st.punitive = cents(fields.punitive) || 0;
    if ("punitiveUncapped" in fields) st.punitiveUncapped = !!fields.punitiveUncapped;
    if ("ruling" in fields && RULINGS[fields.ruling] != null) st.ruling = str(fields.ruling);
    if ("response" in fields && RESPONSES[fields.response] != null) st.response = str(fields.response);
    return save(caseData, st);
  }
  const nextId = items => `V${items.reduce((n, x) => Math.max(n, Number(x.id.replace(/\D/g, "")) || 0), 0) + 1}`;
  function addLine(caseData, fields = {}) {
    if (!str(fields.label)) return { error: "Name the category (e.g. Medical expenses)." };
    const st = state(caseData), l = cleanLine({ ...fields, id: nextId(st.lines) });
    st.lines.push(l); save(caseData, st);
    return { line: l };
  }
  function setLine(caseData, id, fields = {}) {
    const st = state(caseData), i = st.lines.findIndex(l => l.id === id || l.label.toLowerCase() === str(id).toLowerCase());
    if (i < 0) return { error: `No line ${id}.` };
    st.lines[i] = cleanLine({ ...st.lines[i], ...fields, id: st.lines[i].id });
    save(caseData, st);
    return { line: st.lines[i] };
  }
  function removeLine(caseData, id) { const st = state(caseData); st.lines = st.lines.filter(l => l.id !== id); save(caseData, st); }
  /** Adds a line for each damages-table category not already listed, with the proved amount from the table. */
  function importDamages(caseData) {
    const D = damages();
    if (!D) return { added: 0 };
    const st = state(caseData), have = new Set(st.lines.map(l => l.label.toLowerCase()));
    let added = 0;
    for (const c of D.totals(caseData).byCategory) {
      if (have.has(c.category.toLowerCase())) continue;
      const cites = D.kept(caseData).filter(l => l.category === c.category && l.cite).map(l => l.cite);
      st.lines.push(cleanLine({ id: nextId(st.lines), label: c.category, awarded: 0, proved: c.amount, cites: [...new Set(cites)].join("; ") }));
      added++;
    }
    save(caseData, st);
    return { added };
  }

  const weAre = c => { const P = side(); return P ? str(P.ourSide(c && c.partyRole)).toLowerCase() : "plaintiff"; };
  /** The comparison and what we can ask for. */
  function analyze(caseData, { law = "US" } = {}) {
    const st = state(caseData), us = weAre(caseData);
    const rows = st.lines.map(l => ({ ...l, diff: l.proved == null ? null : l.awarded - l.proved }));
    const awarded = rows.reduce((s, r) => s + r.awarded, 0) + st.punitive;
    const short = rows.filter(r => r.diff != null && r.diff < 0), over = rows.filter(r => r.diff != null && r.diff > 0);
    const capped = isGA(law) && !st.punitiveUncapped && st.punitive > GA_PUNITIVE_CAP ? st.punitive - GA_PUNITIVE_CAP : 0;
    let kind = "", target = awarded, available = true, why = "";
    if (us === "plaintiff") {
      if (short.length) { kind = "additur"; target = awarded - short.reduce((s, r) => s + r.diff, 0); }
      if (kind && !isGA(law)) { available = false; why = "Federal courts can't increase a jury's award (Dimick v. Schiedt, 293 U.S. 474 (1935)). Ask for a new trial on damages instead."; }
    } else {
      if (over.length || capped) { kind = "remittitur"; target = awarded - over.reduce((s, r) => s + r.diff, 0) - capped; }
    }
    return { we: us, rows, awarded, punitive: st.punitive, capped, kind, target, change: target - awarded, available, why,
      short: short.map(r => r.id), over: over.map(r => r.id), unproved: rows.filter(r => r.proved == null && r.awarded).map(r => r.id) };
  }

  function deadline(caseData, { law = "US" } = {}) {
    const R = recon(), st = state(caseData);
    if (!R || !st.judgmentOn) return { due: "", note: "Enter the date the judgment was entered to see the deadline (filed with the motion for new trial)." };
    const d = R.deadline(caseData, { kind: "new-trial", ruling: { date: st.judgmentOn } }, isGA(law) ? "GA" : "US");
    return { due: d.due || "", note: `${d.days || ""} days after the judgment is entered (${d.cite}), with the motion for new trial.`.trim() };
  }

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const a = analyze(caseData, { law }), st = state(caseData), out = [], d = deadline(caseData, { law });
    if (!st.lines.length) out.push("Add what the jury awarded for each category, and what the evidence supported (bills, wage records, testimony).");
    if (a.unproved.length) out.push("Some categories have no figure in the evidence (pain and suffering, for example). The court judges those by whether the award shocks the conscience or shows passion or prejudice, not by a sum.");
    if (a.capped) out.push(`Punitive damages above $250,000 are usually capped in Georgia (O.C.G.A. § 51-12-5.1(g)) unless the claim is product liability or the defendant acted with specific intent to harm or while impaired: ${money(a.capped)} over the cap.`);
    if (!a.kind) out.push(a.we === "plaintiff" ? "The award isn't below the evidence in any category you entered. If the other side asks to reduce it, you'll usually choose between the lower amount and a new trial." : "The award isn't above the evidence in any category you entered.");
    if (a.kind && !a.available) out.push(a.why);
    if (d.due && !st.filedOn && d.due < today) out.push(`The deadline was ${d.due}. It usually can't be extended.`);
    else if (d.due && !st.filedOn) out.push(`File by ${d.due}: ${d.note}`);
    else if (!d.due) out.push(d.note);
    if (st.ruling === "ordered" && !st.response) out.push("The court ordered a new amount. The party it was ordered against usually has to accept it or take a new trial, by the date in the order.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const title = a => (a.kind === "additur" ? "Motion for Additur or, in the Alternative, for a New Trial on Damages" : "Motion for Remittitur or, in the Alternative, for a New Trial on Damages");
  function motionHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const a = analyze(caseData, { law }), st = state(caseData);
    if (!a.kind) return "";
    const auth = isGA(law) ? "O.C.G.A. § 51-12-12" : a.kind === "remittitur" ? "Fed. R. Civ. P. 59(a)" : "Fed. R. Civ. P. 59(a)";
    const rows = a.rows.map(r => `<tr><td>${esc(r.label)}</td><td style="text-align:right;">${money(r.awarded)}</td><td style="text-align:right;">${r.proved == null ? "No figure in evidence" : money(r.proved)}</td><td>${esc(r.cites)}</td></tr>`).join("");
    const p = [`<p style="text-indent: 0.5in;">${esc(party)} moves under ${esc(auth)} ${a.kind === "additur" ? "for an additur" : "for a remittitur"} or, in the alternative, for a new trial on damages, and shows the Court as follows.</p>`,
      `<p style="text-indent: 0.5in;">1. The jury returned its verdict${st.verdictOn ? ` on ${esc(st.verdictOn)}` : ""} awarding a total of ${money(a.awarded)}${st.judgmentOn ? `, and judgment was entered on ${esc(st.judgmentOn)}` : ""}.</p>`,
      `<p style="text-indent: 0.5in;">2. The award is ${a.kind === "additur" ? "clearly inadequate" : "clearly excessive"} and inconsistent with the preponderance of the evidence, as the evidence for each category shows:</p>`,
      `<table style="width:100%; border-collapse: collapse; line-height: 1.4;" border="1" cellpadding="4"><tr><th>Category</th><th>Awarded</th><th>Supported by the evidence</th><th>Record</th></tr>${rows}${a.punitive ? `<tr><td>Punitive damages</td><td style="text-align:right;">${money(a.punitive)}</td><td></td><td>${a.capped ? "O.C.G.A. § 51-12-5.1(g)" : ""}</td></tr>` : ""}</table>`,
      `<p style="text-indent: 0.5in;">3. ${esc(party)} asks the Court to ${a.kind === "additur" ? "increase" : "reduce"} the award to ${money(a.target)}, and, if the opposing party does not accept that amount, to order a new trial on damages.</p>`,
      `<p style="text-indent: 0.5in;">WHEREFORE, ${esc(party)} asks the Court to grant this motion and such other relief as is just.</p>`];
    return p.join("");
  }

  /** Adds the request as a ground to the motion for new trial (creating it if needed). */
  function sendToNewTrial(caseData, { law = "US" } = {}) {
    const R = recon(), a = analyze(caseData, { law }), st = state(caseData);
    if (!R) return { error: "Motion for new trial isn't available." };
    if (!a.kind) return { error: "There's no amount to ask the court to change from what you entered." };
    let m = R.list(caseData).find(x => x.kind === "new-trial");
    if (!m) m = R.add(caseData, { kind: "new-trial", ruling: { title: "Judgment on the jury's verdict", date: st.judgmentOn } });
    const text = `The award of ${money(a.awarded)} is ${a.kind === "additur" ? "inadequate" : "excessive"} against the evidence; ${a.kind === "additur" ? "an additur" : "a remittitur"} to ${money(a.target)} is requested, or a new trial on damages.`;
    if (m.grounds.some(g => g.text === text)) return { motionId: m.id, added: 0 };
    R.addGround(caseData, m.id, { kind: "weight-of-evidence", text, cites: a.rows.map(r => r.cites).filter(Boolean) });
    return { motionId: m.id, added: 1 };
  }

  return { RULINGS, RESPONSES, GA_PUNITIVE_CAP, money, state, set, addLine, setLine, removeLine, importDamages, analyze, deadline, warnings, title, motionHtml, sendToNewTrial };
});
