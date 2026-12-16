// Routines (#579): record the buttons a person presses (the ones with an agent tool behind them), then save the
// steps as a playbook that runs again on another document. Pure logic shared by the browser and the tests; the
// recorder that watches the buttons is record-routine.js.
//
//   Routines.step(fnName, fnArgs, caseData) -> { tool, args, label, doc } or null (a button that isn't recorded)
//   Routines.generalize(steps)  -> { steps, slots }: the documents named become "{document}", "{document 2}"…
//   Routines.toPlaybook(name, steps, slots) -> a playbook (playbooks.js) whose steps take the slots' values
//   Routines.fill(args, values) -> args with the slots replaced
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Routines = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const need = (name, path) => (typeof module === "object" && module.exports ? require(path) : self[name]);
  const Docs = () => need("CaseDocs", "./case-documents");
  const Audit = () => need("DiscoveryAudit", "./discovery-audit");

  /** The document a button names by its kind and index, as the label tools take ("Exhibit 3", "Discovery 2") */
  function docLabel(caseData, kind, index) {
    const list = Audit().listDocuments(caseData);
    if (kind === "answer") return (list.find(d => d.kind === "answer") || {}).label || "Answer";
    const ofKind = list.filter(d => d.kind === kind);
    return ofKind[index] ? ofKind[index].label : "";
  }

  // The buttons a routine records: the window function the button calls, the tool that does the same, and how the
  // button's arguments become the tool's. Each entry returns { args, label, doc } or null to skip the press.
  const RECORDERS = {
    addDocumentTag: { tool: "tag_document", from: (c, [kind, index, name]) => {
      if (kind !== "exhibit") return null;
      const doc = docLabel(c, kind, index);
      const tag = str(name).replace(/^#/, "").trim();
      return doc && tag ? { args: { exhibitId: doc, tag }, label: `Tag ${doc} "${tag}"`, doc } : null;
    } },
    reanalyzeExhibit: { tool: "reanalyze_exhibit", from: (c, [index]) => {
      const doc = docLabel(c, "exhibit", index);
      return doc ? { args: { exhibitId: doc }, label: `Describe ${doc} again with AI`, doc } : null;
    } },
    ocrDocumentAt: { tool: "read_scanned_pages", from: (c, [kind, index]) => {
      const doc = docLabel(c, kind, index);
      return doc ? { args: { document: doc }, label: `Read the scanned pages of ${doc}`, doc } : null;
    } },
    runFilingCheck: { tool: "check_filings", from: () => ({ args: {}, label: "Check the case against the filings" }) },
    findPersonalInfo: { tool: "find_personal_info", from: () => ({ args: {}, label: "Find personal information to black out" }) },
    suggestGapDiscovery: { tool: "suggest_discovery_for_gaps", from: () => ({ args: { use_ai: false }, label: "Suggest discovery for the proof chart's gaps" }) },
    suggestGapDiscoveryAI: { tool: "suggest_discovery_for_gaps", from: () => ({ args: {}, label: "Draft discovery for the proof chart's gaps with AI" }) }
  };
  const RECORDED = Object.keys(RECORDERS);

  function step(fn, fnArgs, caseData) {
    const r = RECORDERS[fn];
    if (!r) return null;
    let out = null;
    try { out = r.from(caseData, Array.from(fnArgs || [])); } catch { out = null; }
    return out ? { tool: r.tool, args: out.args, label: out.label, doc: out.doc || "" } : null;
  }

  const slotName = i => (i === 0 ? "document" : `document ${i + 1}`);
  const holder = name => `{${name}}`;

  /** Replaces each document named in the steps with a slot, so the routine can run on another document */
  function generalize(steps) {
    const docs = [];
    (steps || []).forEach(s => { if (s.doc && !docs.includes(s.doc)) docs.push(s.doc); });
    const slots = docs.map((d, i) => ({ name: slotName(i), example: d }));
    const swap = v => {
      if (typeof v === "string") { const i = docs.indexOf(v); return i === -1 ? v : holder(slots[i].name); }
      if (Array.isArray(v)) return v.map(swap);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
      return v;
    };
    const out = (steps || []).map(s => {
      const i = docs.indexOf(s.doc);
      return { tool: s.tool, args: swap(s.args), label: i === -1 ? s.label : s.label.split(s.doc).join(`the ${slots[i].name}`) };
    });
    return { steps: out, slots };
  }

  /** The slot names an argument object still holds */
  function slotsIn(args) {
    const found = new Set();
    const walk = v => {
      if (typeof v === "string") (v.match(/\{document(?: \d+)?\}/g) || []).forEach(m => found.add(m.slice(1, -1)));
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(args);
    return [...found];
  }

  /** Args with each slot replaced by its value; { error } names a slot left without one */
  function fill(args, values = {}) {
    const missing = slotsIn(args).filter(n => !str(values[n]).trim());
    if (missing.length) return { error: `Choose the ${missing.join(" and the ")}.` };
    const swap = v => {
      if (typeof v === "string") return v.replace(/\{(document(?: \d+)?)\}/g, (_, n) => str(values[n]).trim());
      if (Array.isArray(v)) return v.map(swap);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
      return v;
    };
    return { args: swap(args) };
  }

  const slug = name => str(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "routine";

  /** A saved routine as a playbook: { id, label, description, routine: true, slots, steps } */
  function toPlaybook(name, steps, slots = [], { existing = [] } = {}) {
    const label = str(name).trim() || "My routine";
    let id = `routine-${slug(label)}`;
    const taken = new Set(existing.map(p => p.id));
    for (let n = 2; taken.has(id); n++) id = `routine-${slug(label)}-${n}`;
    const used = new Set((steps || []).flatMap(s => slotsIn(s.args)));
    return {
      id, label, routine: true, ai: false,
      description: `Your recorded routine: ${(steps || []).length} step${(steps || []).length === 1 ? "" : "s"}${used.size ? `, on ${[...used].map(n => `the ${n}`).join(" and ")}` : ""}.`,
      slots: (slots || []).filter(s => used.has(s.name)),
      steps: (steps || []).map((s, i) => ({ id: `s${i + 1}`, label: s.label, tool: s.tool, args: s.args }))
    };
  }

  /** Keeps only well-formed saved routines (from storage) */
  function clean(list) {
    return (Array.isArray(list) ? list : []).filter(p => p && typeof p.id === "string" && p.id.startsWith("routine-") && Array.isArray(p.steps) && p.steps.length)
      .map(p => ({ ...p, routine: true, slots: Array.isArray(p.slots) ? p.slots : [],
        steps: p.steps.filter(s => s && typeof s.tool === "string").map((s, i) => ({ id: s.id || `s${i + 1}`, label: str(s.label) || s.tool, tool: s.tool, args: s.args && typeof s.args === "object" ? s.args : {} })) }));
  }

  return { RECORDERS, RECORDED, docLabel, step, generalize, slotsIn, fill, toPlaybook, clean };
});
