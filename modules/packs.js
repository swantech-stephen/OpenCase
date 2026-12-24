// Packs: sets of tools that ship with SuperSuit but stay out of the way until a matter turns them on (Case → More →
// Packs). An off pack's buttons leave the menus, the command palette offers to turn it on instead of opening them,
// and its agent tools aren't offered to the model. Nothing is deleted: what a pack's tools saved stays in the case.
//
// A pack says where its buttons are (`where`: the Situations launcher or menu headings in opencase.html); the
// windows and agent tools behind them are worked out by `npm run packs` into pack-map.js. A matter's choice is
// caseData.packs[id]; with no choice yet, `auto` decides (a pack the matter already uses is on). Pure: shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Packs = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const inNode = typeof module === "object" && module.exports;
  const root = typeof self !== "undefined" ? self : {};
  const PackMap = inNode ? require("./pack-map.js") : root.PackMap;
  const CaseKinds = inNode ? require("./case-kinds.js") : root.CaseKinds;
  const MatterType = inNode ? require("./matter-type.js") : root.MatterType;
  const has = v => {
    if (!v) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object") return Object.keys(v).some(k => has(v[k]));
    return Boolean(v);
  };
  const matter = c => (MatterType ? MatterType.of(c || {}) : "lawsuit");

  // Windows every kind of matter uses, whatever heading their button is under: letters and calls, asking for records,
  // the court's rules and orders. They are the core's and never go off with a pack.
  const CORE_OPENS = ["openCorrespondence", "openOutgoingCheck", "openRecordsRequests", "openDataRequests", "openPoliceReport", "openPreservationLetters",
    "openContactChange", "openServiceLog", "openCourtAccess", "openFeeWaiver", "openDocketWatch", "openPrecedentSearch", "openCourtRules", "openFilingsLibrary", "openHearingPrep"];

  const PACKS = [
    { id: "disputes", label: "Everyday disputes", detail: "Step-by-step tools for one kind of problem: a deposit, unpaid wages, a debt collector, a ticket, an insurance claim and about 140 more (the Situations button).",
      where: [{ menu: "Situations" }],
      auto: c => !!(c && c.caseInfo && c.caseInfo.caseKind) || (CaseKinds ? CaseKinds.KINDS.some(k => k.data && has(c && c[k.data])) : false) || matter(c) === "personal" },
    { id: "discovery", label: "Discovery", detail: "The discovery plan, gaps and deficiencies, depositions, subpoenas and inspections, and letters to keep or get evidence.",
      where: [{ menu: "Discovery & court", heading: "Discovery" }, { menu: "Discovery & court", heading: "Depositions, subpoenas and inspections" }, { menu: "Discovery & court", heading: "Evidence to keep or get" }],
      auto: c => matter(c) === "lawsuit" },
    { id: "procedure", label: "Court procedure", detail: "Starting a case and defaults, parties and pleadings, where the case is heard, service and getting to court.",
      where: [{ menu: "Discovery & court", heading: "Starting out and defaults" }, { menu: "Discovery & court", heading: "Parties, pleadings and where the case is" }, { menu: "Discovery & court", heading: "Service and getting to court" }],
      auto: c => matter(c) === "lawsuit" },
    { id: "motions", label: "Motions", detail: "Building and answering motions, hearings, the other side's pleading, and summary judgment.",
      where: [{ menu: "Motions & trial", heading: "Motions" }, { menu: "Motions & trial", heading: "Their pleading" }, { menu: "Motions & trial", heading: "Summary judgment" }],
      auto: c => matter(c) === "lawsuit" },
    { id: "trial", label: "Trial", detail: "Getting ready for trial, exhibits, and what happens at trial: mock trial, jury selection, outlines, the trial notebook, live trial.",
      where: [{ menu: "Motions & trial", heading: "Getting ready for trial" }, { menu: "Motions & trial", heading: "Exhibits" }, { menu: "Motions & trial", heading: "At trial" }],
      auto: c => matter(c) === "lawsuit" },
    { id: "judgment", label: "After judgment", detail: "After a ruling or verdict: new trial and reconsideration, appeals, costs and fees, collecting or answering a judgment.",
      where: [{ menu: "Motions & trial", heading: "After a ruling or verdict" }, { menu: "Case", heading: "After judgment" }],
      auto: c => matter(c) === "lawsuit" },
    { id: "business", label: "Business records", detail: "Payroll, contracts and the records a small business keeps.",
      where: [{ menu: "Records", heading: "Business" }],
      auto: c => ["business", "farm"].includes(matter(c)) || has(c && c.payroll) || has(c && c.contracts) || has(c && c.businessRecords) },
    { id: "farm", label: "Farm records", detail: "Field and livestock logs, crop insurance, farm programs, leases, pesticide records, marketing and the stand board.",
      where: [{ menu: "Records", heading: "Farm" }],
      auto: c => matter(c) === "farm" || has(c && c.farm) || has(c && c.farmLogs) }
  ];
  const find = id => PACKS.find(p => p.id === id) || null;

  /** Whether a pack is on for this matter: the matter's own choice, or else what it already uses */
  function isOn(caseData, id) {
    const p = find(id);
    if (!p) return true;
    const choice = caseData && caseData.packs && typeof caseData.packs === "object" ? caseData.packs[id] : undefined;
    if (typeof choice === "boolean") return choice;
    try { return !!p.auto(caseData || {}); } catch { return true; }
  }

  function set(caseData, id, on) {
    if (!find(id)) return { error: `There is no pack "${id}". Packs: ${PACKS.map(p => p.id).join(", ")}.` };
    if (!caseData.packs || typeof caseData.packs !== "object" || Array.isArray(caseData.packs)) caseData.packs = {};
    caseData.packs[id] = !!on;
    return { ok: true, id, on: !!on };
  }

  /** Every pack for the Packs window: { id, label, detail, on, chosen, windows, tools } */
  function list(caseData) {
    return PACKS.map(p => ({ id: p.id, label: p.label, detail: p.detail, on: isOn(caseData, p.id),
      chosen: !!(caseData && caseData.packs && typeof caseData.packs[p.id] === "boolean"),
      windows: ((PackMap || {})[p.id] || { opens: [] }).opens.length, tools: ((PackMap || {})[p.id] || { tools: [] }).tools.length }));
  }

  // A window or tool can be in two packs (Court orders is in Everyday disputes and After judgment): it is off only
  // when every pack that has it is off
  const byTool = new Map(), byOpen = new Map();
  const note = (map, key, id) => map.set(key, [...(map.get(key) || []), id]);
  PACKS.forEach(p => {
    const m = (PackMap || {})[p.id] || { opens: [], tools: [] };
    m.tools.forEach(t => note(byTool, t, p.id));
    m.opens.forEach(o => note(byOpen, o, p.id));
  });
  /** The packs an agent tool or a window's function belongs to ([] for the core) */
  const packsOfTool = name => byTool.get(String(name || "")) || [];
  const packsOfOpen = fn => byOpen.get(String(fn || "")) || [];
  /** The pack to turn on for a window that is off now ("" when it is showing or in the core) */
  const offPackOfOpen = (caseData, fn) => { const ps = packsOfOpen(fn); return ps.length && ps.every(id => !isOn(caseData, id)) ? ps[0] : ""; };

  /** The agent tools to leave out of a request: those whose packs are all off for this matter */
  function offTools(caseData) {
    const off = new Set();
    byTool.forEach((ids, t) => { if (ids.every(id => !isOn(caseData, id))) off.add(t); });
    return off;
  }
  /** OpenAI-style tool definitions without the off packs' tools */
  function filterTools(caseData, tools) {
    const off = offTools(caseData);
    return off.size ? (tools || []).filter(t => !off.has(t && t.function ? t.function.name : t && t.name)) : tools || [];
  }

  return { CORE_OPENS, PACKS, find, isOn, set, list, packsOfTool, packsOfOpen, offPackOfOpen, offTools, filterTools };
});
