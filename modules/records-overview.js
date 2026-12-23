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

  return { GROUPS, AREAS: AREAS.map(a => ({ id: a.id, label: a.label, group: a.group, open: a.open, farm: !!a.farm })), overview, summaryText };
});
