// Emergency binder (#1116). One printout, pulled from every records area, for whoever steps in if the user can't:
// where the papers are, insurance and agents, people to call, vehicles and property, the business and its owners,
// farm leases, and the dates coming due. Account and policy numbers are masked to the last four unless asked.
// It only lists what the user recorded. No DOM; the page calls EmergencyBinder.html(caseData, opts).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EmergencyBinder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const money = c => `$${(Math.round(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  /** Keeps the last four characters of a number: "••••1234" */
  const mask = v => { const s = str(v).replace(/\s+/g, ""); return s.length > 4 ? `••••${s.slice(-4)}` : s; };
  /** Masks number-like words (five or more digits, not a date) inside free text, like a deadline title */
  const maskText = t => str(t).replace(/#?[A-Za-z0-9-]*\d[A-Za-z0-9-]*/g, w => (/^\d{4}-\d{2}-\d{2}$/.test(w) || (w.match(/\d/g) || []).length < 5 ? w : mask(w.replace(/^#/, ""))));

  const SECTIONS = [
    { id: "papers", label: "Where the papers are" },
    { id: "insurance", label: "Insurance" },
    { id: "loans", label: "Loans and what is owed" },
    { id: "people", label: "People to call" },
    { id: "property", label: "Vehicles and property" },
    { id: "business", label: "Business" },
    { id: "farm", label: "Farm leases", farm: true },
    { id: "dates", label: "Dates coming due" }
  ];

  function papers(c) {
    const P = mod("important-papers", "ImportantPapers"); if (!P) return [];
    return P.read(c).map(x => ({ label: x.label || (P.KINDS[x.kind] && P.KINDS[x.kind].label) || "Paper", whose: x.whose, where: x.where || "Place not written down", last4: x.last4, tellWho: x.tellWho, expires: x.expires }));
  }
  function insurance(c, full) {
    const I = mod("insurance-policies", "InsurancePolicies"); if (!I) return [];
    return I.list(c).filter(p => !p.cancelledOn).map(p => ({ kind: I.KINDS[p.kind] || p.kind, carrier: p.carrier, number: full ? p.number : mask(p.number), agent: p.agent, agentContact: p.agentContact, covers: p.covers, renewsOn: p.renewsOn, premium: p.premium, openClaims: arr(p.claims).filter(x => x.status === "open").map(x => x.what) }));
  }
  function loans(c, full) {
    const L = mod("loans", "Loans"); if (!L) return [];
    return L.list(c).filter(l => !l.paidOff).map(l => ({ kind: L.KINDS[l.kind] || l.kind, lender: l.lender, number: full ? l.number : mask(l.number), contact: l.contact, balance: l.balance, balanceAsOf: l.balanceAsOf, payment: l.payment, every: l.every, nextDue: l.nextDue, collateral: l.collateral }));
  }
  function people(c) {
    return arr(c.people).filter(p => p && p.name && !p.proposed && (p.contact || p.organization)).map(p => ({ name: p.name, role: p.role, organization: p.organization, contact: p.contact }));
  }
  function property(c, full) {
    const E = mod("equipment", "Equipment");
    const label = k => (E && E.kindOf ? E.kindOf(k).label : k);
    return arr(c.equipment).filter(x => x && x.name && !x.gone).map(x => ({ name: x.name, kind: label(x.kind), vehicle: x.kind === "vehicle", serial: full ? x.serial : mask(x.serial), makeModel: [x.make, x.model].filter(Boolean).join(" ") }))
      .sort((a, b) => (a.vehicle === b.vehicle ? 0 : a.vehicle ? -1 : 1));
  }
  function business(c, full) {
    const B = mod("business-records", "BusinessRecords"); if (!B) return [];
    return B.read(c).entities.map(e => ({ name: e.name, kind: B.KINDS[e.kind] || e.kind, state: e.state, number: full ? e.number : mask(e.number), agent: e.agent, owners: arr(e.owners).map(o => `${o.name}${o.share ? ` (${o.share}%)` : ""}`), agreementOnFile: !!e.agreementOnFile, reportDue: e.reportDue }));
  }
  function farm(c) {
    const L = mod("farm-leases", "FarmLeases"); if (!L) return [];
    return L.read(c).leases.map(l => ({ other: l.other, otherContact: l.otherContact, role: l.role, acres: l.acres, kind: l.kind, noticeBy: l.noticeBy, written: !!l.written }));
  }
  function dates(c, today, days, full) {
    const R = mod("deadline-rules", "DeadlineRules"); if (!R) return [];
    let list = []; try { list = R.list(c) || []; } catch { list = []; }
    const until = addDays(today, days);
    return list.filter(d => d && !d.done && d.due && d.due >= today && d.due <= until).map(d => ({ due: d.due, title: full ? d.title : maskText(d.title) })).sort((a, b) => (a.due < b.due ? -1 : 1)).slice(0, 40);
  }

  /** The binder's contents: { sections: { id: rows[] }, counts, missing[], full } */
  function gather(caseData, { sections, full = false, farm: showFarm = true, today = todayIso(), days = 120 } = {}) {
    const c = obj(caseData), want = new Set(arr(sections).length ? sections : SECTIONS.filter(s => showFarm || !s.farm).map(s => s.id));
    const take = { papers: () => papers(c), insurance: () => insurance(c, full), loans: () => loans(c, full), people: () => people(c), property: () => property(c, full), business: () => business(c, full), farm: () => farm(c), dates: () => dates(c, today, days, full) };
    const out = {}, counts = {};
    for (const s of SECTIONS) if (want.has(s.id)) { try { out[s.id] = take[s.id](); } catch { out[s.id] = []; } counts[s.id] = out[s.id].length; }
    const missing = [];
    if (out.papers && !out.papers.length) missing.push("No important papers listed: add where the will, deeds, titles and IDs are kept.");
    if (out.papers && out.papers.some(p => p.where === "Place not written down")) missing.push("Some papers don't say where the original is kept.");
    if (out.insurance && out.insurance.some(p => !p.agentContact)) missing.push("Some policies have no agent phone or email.");
    if (out.people && !out.people.length) missing.push("No one with contact details in People.");
    if (out.business && out.business.some(b => !b.agreementOnFile)) missing.push("A business has no operating or partnership agreement on file.");
    return { sections: out, counts, missing, full: !!full };
  }

  const li = parts => `<li>${parts.filter(Boolean).join(" · ")}</li>`;
  const ul = (rows, f, empty) => (rows.length ? `<ul>${rows.map(f).join("")}</ul>` : `<p>[${empty}]</p>`);
  const RENDER = {
    papers: rows => { const places = [...new Set(rows.map(r => r.where))]; return rows.length ? places.map(pl => `<h4>${esc(pl)}</h4>${ul(rows.filter(r => r.where === pl), r => li([`<strong>${esc(r.label)}</strong>`, r.whose && esc(r.whose), r.last4 && `ending ${esc(r.last4)}`, r.expires && `expires ${esc(r.expires)}`, r.tellWho && `knows where: ${esc(r.tellWho)}`]), "")}`).join("") : "<p>[None listed.]</p>"; },
    insurance: rows => ul(rows, r => li([`<strong>${esc(r.kind)}: ${esc(r.carrier)}</strong>`, r.number && `policy ${esc(r.number)}`, r.covers && esc(r.covers), r.agent && `agent ${esc(r.agent)}`, r.agentContact && esc(r.agentContact), r.renewsOn && `renews ${esc(r.renewsOn)}`, r.premium && `${money(r.premium)} a term`, r.openClaims.length && `open claim: ${r.openClaims.map(esc).join("; ")}`]), "None listed."),
    loans: rows => ul(rows, r => li([`<strong>${esc(r.kind)}: ${esc(r.lender)}</strong>`, r.number && `loan ${esc(r.number)}`, r.contact && esc(r.contact), r.balance && `about ${money(r.balance)} owed${r.balanceAsOf ? ` as of ${esc(r.balanceAsOf)}` : ""}`, r.payment && `${money(r.payment)} every ${r.every} mo`, r.nextDue && `next due ${esc(r.nextDue)}`, r.collateral && `collateral: ${esc(r.collateral)}`]), "None listed."),
    people: rows => ul(rows, r => li([`<strong>${esc(r.name)}</strong>`, r.role && r.role !== "Other" && esc(r.role), r.organization && esc(r.organization), r.contact && esc(r.contact)]), "None with contact details."),
    property: rows => ul(rows, r => li([`<strong>${esc(r.name)}</strong>`, esc(r.kind), r.makeModel && esc(r.makeModel), r.serial && `${r.vehicle ? "VIN/serial" : "serial"} ${esc(r.serial)}`]), "None listed."),
    business: rows => ul(rows, r => li([`<strong>${esc(r.name)}</strong>`, esc(r.kind), r.state && esc(r.state), r.number && `state no. ${esc(r.number)}`, r.agent && `registered agent ${esc(r.agent)}`, r.owners.length && `owners: ${r.owners.map(esc).join(", ")}`, r.agreementOnFile ? "agreement on file" : "no agreement on file", r.reportDue && `yearly report due ${esc(r.reportDue)} (MM-DD)`]), "None listed."),
    farm: rows => ul(rows, r => li([`<strong>${esc(r.other || "Lease")}</strong>`, r.role && esc(r.role), r.acres && `${esc(r.acres)} acres`, r.kind && esc(r.kind), r.otherContact && esc(r.otherContact), r.noticeBy && `notice by ${esc(r.noticeBy)} (MM-DD)`, r.written ? "written" : "not written down"]), "None listed."),
    dates: rows => ul(rows, r => li([`<strong>${esc(r.due)}</strong>`, esc(r.title)]), "Nothing due soon.")
  };

  /** The printable binder */
  function html(caseData, opts = {}) {
    const g = gather(caseData, opts), today = opts.today || todayIso();
    const body = SECTIONS.filter(s => g.sections[s.id]).map(s => `<h3>${esc(s.label)}</h3>${RENDER[s.id](g.sections[s.id])}`).join("");
    return `<h2>Emergency binder${opts.owner ? `: ${esc(opts.owner)}` : ""}</h2><p>Prepared ${esc(today)}. ${g.full ? "Full numbers are shown; keep this copy somewhere safe." : "Account, policy and serial numbers show only the last four."}</p>`
      + body + "<p><em>This is a list of what was recorded. It is not a will, a power of attorney or advice, and it does not give anyone authority to act.</em></p>";
  }

  function summaryText(caseData, opts = {}) {
    const g = gather(caseData, opts);
    return SECTIONS.filter(s => g.sections[s.id]).map(s => `${s.label}: ${g.counts[s.id]}`).join("; ") + (g.missing.length ? `. Missing: ${g.missing.join(" ")}` : "");
  }

  return { SECTIONS, mask, maskText, gather, html, summaryText };
});
