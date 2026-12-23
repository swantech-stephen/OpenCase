// Records overview (#1114, part of #1071): every records area on one screen, with how many things it holds and what
// it flags (missing proof, renewals due, unpaid, unsigned), flagged areas first. Reads each area's own module; never
// writes. Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordsOverview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const warn = (m, c, today) => (m && typeof m.warnings === "function" ? m.warnings(c, { today }) || [] : []);
  const GROUPS = ["Everyday", "Home and vehicles", "Money and work", "Business", "Farm"];

  const AREAS = [
    { id: "testify", label: "Testify", group: "Everyday", open: "openTestify", count: c => arr(c.testify).filter(n => n && !n.archived).length, flags: (c, today) => { const todos = arr(c.testify).filter(n => n && !n.archived && /(^|\s)- \[ \]/.test(n.text || "")).length; return todos ? [`${todos} note${todos === 1 ? "" : "s"} with unchecked to-dos.`] : []; } },
    { id: "journal", label: "Journal", group: "Everyday", open: "openIncidentJournal", count: c => arr(c.journal).length, flags: () => [] },
    { id: "people", label: "People", group: "Everyday", open: "openPeople", count: c => arr(c.people).length, flags: () => [] },
    { id: "renewals", label: "Dates and renewals", group: "Everyday", open: "openRenewals", count: c => arr(c.renewals).filter(r => r && !r.done).length,
      flags: (c, today) => { const R = mod("renewals", "Renewals"); const rows = R ? R.list(c).filter(r => !r.done) : []; const past = rows.filter(r => r.due < today), soon = rows.filter(r => r.due >= today && r.due <= addDays(today, 30));
        return [...past.map(r => `${r.title}: past due ${r.due}.`), ...soon.map(r => `${r.title}: due ${r.due}.`)]; } },
    { id: "papers", label: "Important papers", group: "Everyday", open: "openImportantPapers", count: c => arr(c.importantPapers).length, flags: (c, t) => warn(mod("important-papers", "ImportantPapers"), c, t) },
    { id: "equipment", label: "Equipment and property", group: "Home and vehicles", open: "openEquipment", count: c => arr(c.equipment).filter(r => r && !r.gone).length,
      flags: (c, today) => { const E = mod("equipment", "Equipment"); if (!E) return []; return E.list(c).filter(r => !r.gone && E.nextService(r) && E.nextService(r) <= addDays(today, 14)).map(r => `${r.name}: service due ${E.nextService(r)}.`); } },
    { id: "vehicles", label: "Vehicle log", group: "Home and vehicles", open: "openVehicleLog", count: c => arr(c.equipment).filter(r => r && r.kind === "vehicle" && !r.gone).length, flags: (c, t) => warn(mod("vehicle-log", "VehicleLog"), c, t) },
    { id: "inventory", label: "Home inventory", group: "Home and vehicles", open: "openHomeInventory", count: c => arr(obj(c.homeInventory).items).length, flags: (c, t) => warn(mod("home-inventory", "HomeInventory"), c, t) },
    { id: "insurance", label: "Insurance policies", group: "Home and vehicles", open: "openInsurancePolicies", count: c => arr(c.insurancePolicies).filter(p => p && !p.cancelledOn).length, flags: (c, t) => warn(mod("insurance-policies", "InsurancePolicies"), c, t) },
    { id: "money", label: "Money", group: "Money and work", open: "openPayments", count: c => arr(obj(c.payments).lines).length, flags: () => [] },
    { id: "loans", label: "Loans and debts", group: "Money and work", open: "openLoans", count: c => arr(c.loans).filter(l => l && !l.paidOff).length, flags: (c, t) => warn(mod("loans", "Loans"), c, t) },
    { id: "contracts", label: "Contracts", group: "Money and work", open: "openContracts", count: c => arr(c.contracts).length, flags: (c, t) => warn(mod("contracts", "Contracts"), c, t) },
    { id: "payroll", label: "Hours and pay records", group: "Business", open: "openPayrollRecords", count: c => arr(obj(c.payrollRecords).workers).length, flags: (c, t) => warn(mod("payroll-records", "PayrollRecords"), c, t) },
    { id: "business", label: "Business records", group: "Business", open: "openBusinessRecords", count: c => arr(obj(c.businessRecords).entities).length, flags: (c, t) => warn(mod("business-records", "BusinessRecords"), c, t) },
    { id: "counter-sales", label: "Sales log", group: "Business", open: "openSalesLog", count: c => arr(obj(c.sales).entries).length, flags: () => [] },
    { id: "farm", label: "Fields and animals", group: "Farm", farm: true, open: "openFarmLogs", count: c => arr(obj(c.farm).fields).length + arr(obj(c.farm).animals).length, flags: () => [] },
    { id: "crop", label: "Crop and livestock insurance", group: "Farm", farm: true, open: "openCropInsurance", count: c => arr(obj(c.cropInsurance).losses).length, flags: (c, t) => warn(mod("crop-insurance", "CropInsurance"), c, t) },
    { id: "programs", label: "Farm programs", group: "Farm", farm: true, open: "openFarmPrograms", count: c => arr(obj(c.farmPrograms).programs).length, flags: (c, t) => warn(mod("farm-programs", "FarmPrograms"), c, t) },
    { id: "leases", label: "Farmland leases", group: "Farm", farm: true, open: "openFarmLeases", count: c => arr(obj(c.farmLeases).leases).length, flags: (c, t) => warn(mod("farm-leases", "FarmLeases"), c, t) },
    { id: "pesticide", label: "Pesticide records", group: "Farm", farm: true, open: "openPesticideRecords", count: c => arr(obj(c.pesticideRecords).applications).length, flags: (c, t) => warn(mod("pesticide-records", "PesticideRecords"), c, t) },
    { id: "sales", label: "Grain and livestock sales", group: "Farm", farm: true, open: "openFarmMarketing", count: c => arr(obj(c.farmMarketing).contracts).length, flags: (c, t) => warn(mod("farm-marketing", "FarmMarketing"), c, t) }
  ];

  /** Every area: { id, label, group, open, count, flags[] }, flagged first then by group; { farm } includes farm areas */
  function overview(caseData, { today = todayIso(), farm = true } = {}) {
    const c = caseData || {};
    const rows = AREAS.filter(a => farm || !a.farm).map(a => {
      let count = 0, flags = [];
      // An area with nothing in it has nothing to flag; reading it must never change the case
      try { count = a.count(c) || 0; } catch { count = 0; }
      if (count) try { flags = (a.flags(c, today) || []).filter(Boolean); } catch { flags = []; }
      return { id: a.id, label: a.label, group: a.group, open: a.open, count, flags };
    });
    const gi = g => GROUPS.indexOf(g);
    return rows.sort((x, y) => (!!y.flags.length - !!x.flags.length) || gi(x.group) - gi(y.group));
  }
  /** One short text block for the agent */
  function summaryText(caseData, opts = {}) {
    const rows = overview(caseData, opts), used = rows.filter(r => r.count);
    if (!used.length) return "No records kept yet.";
    return used.map(r => `${r.label}: ${r.count}${r.flags.length ? `\n${r.flags.slice(0, 5).map(f => `  - ${f}`).join("\n")}${r.flags.length > 5 ? `\n  - and ${r.flags.length - 5} more` : ""}` : ""}`).join("\n");
  }

  const pretty = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m[2] - 1]} ${Number(m[3])}, ${m[1]}` : iso; };
  const DISCLAIMER = "This is general information to help you keep your records in order, not legal, tax or financial advice.";

  /**
   * What to do next on a records matter (#1379), in place of a lawsuit's next steps: what is due soon, the areas
   * that need a look, then the gaps. [{ id, title, detail, urgent, action: { fn, label } }]
   */
  function nextSteps(caseData, { today = todayIso(), farm = true } = {}) {
    const c = caseData || {}, steps = [];
    const CD = mod("case-documents", "CaseDocs");
    let docs = arr(c.exhibits).length;
    try { if (CD) docs = CD.exhibits(c).length; } catch {}
    if (!docs) steps.push({ id: "papers", title: "Add the papers you already have", detail: "Receipts, contracts, policies, letters and photos. They are read and sorted by kind, with the dates found on them.", action: { fn: "startWithPapers", label: "Start with your papers" } });
    // A playbook offered when its time comes (#1398): last month's close in a month's first week, tax time from
    // January to April. Each can be put off, and stays off for that month or year.
    const MR = mod("month-review", "MonthReview"), off = new Set(arr(c.recordsOffersOff));
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
    if (MR && dm) {
      const y = Number(dm[1]), mo = Number(dm[2]), day = Number(dm[3]);
      const last = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
      let kept = false;
      try { kept = day <= 7 && !MR.build(c, { month: last, today, farm }).empty; } catch {}
      if (kept && !off.has(`month-${last}`)) steps.push({ id: `offer-month-${last}`, offer: `month-${last}`, title: `Close out ${MR.label(last)}`,
        detail: "The month added up, the papers that look missing, the readings to check and what is due next, in one brief. It changes nothing.", action: { fn: "openPlaybooks", arg: "month-end", label: "Close out the month" } });
      let lastYear = false;
      try { lastYear = mo <= 4 && MR.months(c).some(m => m.startsWith(`${y - 1}-`)); } catch {}
      if (lastYear && !off.has(`tax-${y - 1}`)) steps.push({ id: `offer-tax-${y - 1}`, offer: `tax-${y - 1}`, title: `Get ${y - 1}'s records ready for tax time`,
        detail: "Gathers the year's records for a preparer and lists what looks missing. It gathers records; it gives no tax advice.", action: { fn: "openPlaybooks", arg: "tax-time", label: "Get ready for tax time" } });
    }
    const R = mod("renewals", "Renewals");
    const due = R ? R.list(c).filter(r => !r.done && r.due && r.due <= addDays(today, 60)).sort((x, y) => x.due.localeCompare(y.due)) : [];
    for (const r of due.slice(0, 3)) {
      steps.push({ id: `due-${r.id}`, urgent: r.due <= addDays(today, 14), title: `${r.title}: due ${pretty(r.due)}${r.due < today ? " (past)" : ""}`, detail: "Mark it renewed when it is done, and keep the new paper with it.", action: { fn: "openRenewals", label: "Dates and renewals" } });
    }
    for (const a of overview(c, { today, farm }).filter(a => a.flags.length && !(a.id === "renewals" && due.length)).slice(0, 3)) {
      steps.push({ id: `look-${a.id}`, title: `${a.label}: ${a.flags.length === 1 ? "one thing needs a look" : `${a.flags.length} things need a look`}`, detail: String(a.flags[0]).slice(0, 220), action: { fn: a.open, label: a.label } });
    }
    if (R && !R.list(c).length) steps.push({ id: "dates", title: "Add the dates that come around", detail: "Licenses, registrations, leases, insurance and tax dates, so nothing lapses without your noticing.", action: { fn: "openRenewals", label: "Dates and renewals" } });
    if (docs && !arr(obj(c.payments).lines).length) steps.push({ id: "money", title: "Keep the money in one place", detail: "Invoices, receipts and payments in date order, each with the page it is on.", action: { fn: "openPayments", label: "Money" } });
    if (docs >= 3) steps.push({ id: "missing", title: "See which papers are missing", detail: "Statements and bills that come every month or year, with the ones that have a gap.", action: { fn: "openMissingPapers", label: "Missing papers" } });
    steps.push({ id: "overview", title: "Look over everything you keep", detail: "Every area with its count, the ones that need a look first.", action: { fn: "openRecordsOverview", label: "Records overview" } });
    return steps;
  }

  /** Puts an offer off for its month or year; returns true when that changed the matter */
  function putOff(caseData, offer) {
    const key = String(offer || "");
    if (!/^(month-\d{4}-\d{2}|tax-\d{4})$/.test(key)) return false;
    const list = arr(caseData.recordsOffersOff);
    if (list.includes(key)) return false;
    caseData.recordsOffersOff = [...list, key].slice(-24);
    return true;
  }

  return { putOff, GROUPS, AREAS: AREAS.map(a => ({ id: a.id, label: a.label, group: a.group, open: a.open, farm: !!a.farm })), overview, summaryText, nextSteps, DISCLAIMER };
});
