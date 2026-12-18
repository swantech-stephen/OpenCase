// Grant planner plugin (issue #1064): the logic, with no page code, so the panel, the agent tool and the tests
// all call the same functions. The data lives in the case under caseData.plugins["grant-planner"]:
//   { project: { title, need, goals, outcomes, timeline }, grants: [grant] }
//   grant: { id, funder, program, deadline, cap, matchType, match, indirectRate, eligibility, status, notes, items: [item] }
//   item:  { id, category, description, qty, unitCost, vendor, quote, matchShare, why }
// No program's rules are built in: the cap, match and indirect rate come from the funder's notice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GrantPlanner = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CATEGORIES = [
    { id: "equipment", label: "Equipment", hint: "Machinery, tools and anything that lasts more than a year (tractor, cooler, irrigation)" },
    { id: "supplies", label: "Supplies", hint: "Seed, feed, fencing, small tools, packaging" },
    { id: "personnel", label: "Personnel", hint: "Wages and benefits for people doing the project's work" },
    { id: "contractual", label: "Contractual", hint: "Contractors, consultants, installers, engineers" },
    { id: "construction", label: "Construction", hint: "Buildings, high tunnels, wells, structures" },
    { id: "travel", label: "Travel", hint: "Mileage, lodging and fees for project travel" },
    { id: "training", label: "Training and outreach", hint: "Workshops, field days, certification courses" },
    { id: "other", label: "Other", hint: "Anything that fits nowhere else (permits, testing, software)" },
    { id: "indirect", label: "Indirect costs", hint: "Overhead the funder allows as a rate of direct costs" }
  ];
  const STATUSES = [
    { id: "researching", label: "Researching" },
    { id: "drafting", label: "Drafting" },
    { id: "submitted", label: "Submitted" },
    { id: "awarded", label: "Awarded" },
    { id: "declined", label: "Declined" }
  ];
  const MATCH_TYPES = [
    { id: "none", label: "No match required" },
    { id: "percent-total", label: "Percent of the total project cost" },
    { id: "percent-grant", label: "Percent of the grant amount" },
    { id: "amount", label: "A set dollar amount" }
  ];
  const NOTICE = "Planning help, not financial, tax or legal advice. The funder's notice of funding and its rules decide what counts.";

  const str = v => (v == null ? "" : String(v)).trim();
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
  const round = n => Math.round(n * 100) / 100;
  const money = n => `$${round(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const isoOf = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const newId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const catOf = id => CATEGORIES.find(c => c.id === id) || CATEGORIES.find(c => c.id === "other");
  const pick = (list, id, dflt) => (list.some(x => x.id === id) ? id : dflt);

  /** The plugin's object in the case, made if missing */
  function data(caseData) {
    if (!caseData.plugins || typeof caseData.plugins !== "object") caseData.plugins = {};
    const d = caseData.plugins["grant-planner"] && typeof caseData.plugins["grant-planner"] === "object" ? caseData.plugins["grant-planner"] : (caseData.plugins["grant-planner"] = {});
    if (!d.project || typeof d.project !== "object") d.project = { title: "", need: "", goals: "", outcomes: "", timeline: "" };
    if (!Array.isArray(d.grants)) d.grants = [];
    d.grants.forEach(g => { if (!Array.isArray(g.items)) g.items = []; });
    return d;
  }

  function cleanItem(f, old = {}) {
    const has = k => f && Object.prototype.hasOwnProperty.call(f, k);
    const it = {
      id: old.id || newId("item"),
      category: has("category") ? pick(CATEGORIES, str(f.category).toLowerCase(), "other") : old.category || "other",
      description: has("description") ? str(f.description).slice(0, 300) : old.description || "",
      qty: has("qty") ? num(f.qty) : old.qty != null ? old.qty : 1,
      unitCost: has("unitCost") ? num(f.unitCost) : old.unitCost || 0,
      vendor: has("vendor") ? str(f.vendor).slice(0, 120) : old.vendor || "",
      quote: has("quote") ? str(f.quote).slice(0, 60) : old.quote || "",
      matchShare: has("matchShare") ? num(f.matchShare) : old.matchShare || 0,
      why: has("why") ? str(f.why).slice(0, 1000) : old.why || ""
    };
    if (!has("qty") && old.qty == null) it.qty = 1;
    return it;
  }

  function cleanGrant(f, old = {}) {
    const has = k => f && Object.prototype.hasOwnProperty.call(f, k);
    const s = (k, max = 200) => (has(k) ? str(f[k]).slice(0, max) : old[k] || "");
    return {
      id: old.id || newId("grant"),
      funder: s("funder"), program: s("program"),
      deadline: has("deadline") ? isoOf(f.deadline) : old.deadline || "",
      cap: has("cap") ? num(f.cap) : old.cap || 0,
      matchType: has("matchType") ? pick(MATCH_TYPES, str(f.matchType), "none") : old.matchType || "none",
      match: has("match") ? num(f.match) : old.match || 0,
      indirectRate: has("indirectRate") ? num(f.indirectRate) : old.indirectRate || 0,
      eligibility: s("eligibility", 2000), notes: s("notes", 2000),
      status: has("status") ? pick(STATUSES, str(f.status), "researching") : old.status || "researching",
      items: Array.isArray(old.items) ? old.items : []
    };
  }

  /** Adds a grant; returns it */
  function addGrant(caseData, fields = {}) {
    const g = cleanGrant(fields);
    data(caseData).grants.push(g);
    if (Array.isArray(fields.items)) fields.items.forEach(i => addItem(caseData, g.id, i));
    return g;
  }

  function findGrant(caseData, ref) {
    const grants = data(caseData).grants;
    const r = str(ref).toLowerCase();
    if (!r) return grants.length === 1 ? grants[0] : null;
    return grants.find(g => g.id === ref) || grants.find(g => `${g.funder} ${g.program}`.toLowerCase().includes(r)) || null;
  }

  function updateGrant(caseData, ref, fields = {}) {
    const g = findGrant(caseData, ref);
    if (!g) return null;
    Object.assign(g, cleanGrant(fields, g));
    return g;
  }

  function removeGrant(caseData, ref) {
    const d = data(caseData), g = findGrant(caseData, ref);
    if (!g) return false;
    d.grants.splice(d.grants.indexOf(g), 1);
    return true;
  }

  function addItem(caseData, grantRef, fields = {}) {
    const g = findGrant(caseData, grantRef);
    if (!g) return null;
    const it = cleanItem(fields);
    g.items.push(it);
    return it;
  }

  function updateItem(caseData, grantRef, itemId, fields = {}) {
    const g = findGrant(caseData, grantRef);
    const it = g && g.items.find(i => i.id === itemId);
    if (!it) return null;
    Object.assign(it, cleanItem(fields, it));
    return it;
  }

  function removeItem(caseData, grantRef, itemId) {
    const g = findGrant(caseData, grantRef);
    const i = g ? g.items.findIndex(x => x.id === itemId) : -1;
    if (i < 0) return false;
    g.items.splice(i, 1);
    return true;
  }

  /** Copies another grant's line items into this one (new ids), for applying to several funders with one project */
  function copyItems(caseData, fromRef, toRef) {
    const from = findGrant(caseData, fromRef), to = findGrant(caseData, toRef);
    if (!from || !to || from === to) return 0;
    from.items.forEach(i => to.items.push({ ...i, id: newId("item") }));
    return from.items.length;
  }

  function updateProject(caseData, fields = {}) {
    const p = data(caseData).project;
    for (const k of ["title", "need", "goals", "outcomes", "timeline"]) if (Object.prototype.hasOwnProperty.call(fields, k)) p[k] = str(fields[k]).slice(0, 5000);
    return p;
  }

  const itemTotal = it => round(num(it.qty) * num(it.unitCost));
  const itemMatch = it => Math.min(round(num(it.matchShare)), itemTotal(it));

  /** Totals for one grant: by category, direct and indirect, what's asked of the funder and the match */
  function totals(grant) {
    const byCategory = {};
    let total = 0, match = 0, direct = 0, directGrant = 0, indirectGrant = 0;
    for (const it of grant.items || []) {
      const t = itemTotal(it), m = itemMatch(it);
      const c = byCategory[it.category] || (byCategory[it.category] = { total: 0, grant: 0, match: 0, items: 0 });
      c.total = round(c.total + t); c.match = round(c.match + m); c.grant = round(c.total - c.match); c.items++;
      total += t; match += m;
      if (it.category === "indirect") indirectGrant += t - m;
      else { direct += t; directGrant += t - m; }
    }
    total = round(total); match = round(match);
    const request = round(total - match);
    const cap = num(grant.cap);
    let required = 0;
    if (grant.matchType === "percent-total") required = round(total * num(grant.match) / 100);
    else if (grant.matchType === "percent-grant") required = round(request * num(grant.match) / 100);
    else if (grant.matchType === "amount") required = round(num(grant.match));
    return { byCategory, total, match, request, direct: round(direct), directGrant: round(directGrant), indirectGrant: round(indirectGrant), cap, required };
  }

  /** What to fix before applying: [{ level: "problem" | "check", text, itemId? }] */
  function check(grant, { today = new Date().toISOString().slice(0, 10) } = {}) {
    const out = [];
    const t = totals(grant);
    if (!grant.items.length) out.push({ level: "check", text: "No line items yet. List what the project needs to buy or pay for." });
    if (t.cap && t.request > t.cap) out.push({ level: "problem", text: `You're asking for ${money(t.request)}, over the ${money(t.cap)} cap by ${money(t.request - t.cap)}. Cut items or move some to your match.` });
    if (t.required && t.match < t.required) out.push({ level: "problem", text: `The match comes to ${money(t.match)}, short of the ${money(t.required)} required by ${money(t.required - t.match)}. Add your share (cash or in-kind) to some items.` });
    if (num(grant.indirectRate) && t.indirectGrant > round(t.directGrant * num(grant.indirectRate) / 100) + 0.005)
      out.push({ level: "problem", text: `Indirect costs (${money(t.indirectGrant)}) are over ${num(grant.indirectRate)}% of direct costs asked for (${money(round(t.directGrant * num(grant.indirectRate) / 100))}).` });
    if (!num(grant.indirectRate) && t.indirectGrant) out.push({ level: "check", text: "There are indirect costs but no indirect rate entered. Check whether the funder allows them, and at what rate." });
    for (const it of grant.items) {
      const name = it.description || catOf(it.category).label;
      if (!it.description) out.push({ level: "check", itemId: it.id, text: `A ${catOf(it.category).label.toLowerCase()} line has no description.` });
      if (!itemTotal(it)) out.push({ level: "check", itemId: it.id, text: `"${name}" has no cost.` });
      if ((it.category === "equipment" || it.category === "construction") && !it.quote) out.push({ level: "check", itemId: it.id, text: `"${name}" has no quote attached. Funders usually want one for equipment and construction.` });
      if (!it.why && itemTotal(it) >= 1000) out.push({ level: "check", itemId: it.id, text: `"${name}" has no justification: say why the project needs it.` });
      if (num(it.matchShare) > itemTotal(it)) out.push({ level: "check", itemId: it.id, text: `"${name}": your share is more than the item costs.` });
    }
    const dl = isoOf(grant.deadline);
    if (dl && dl < today && (grant.status === "researching" || grant.status === "drafting")) out.push({ level: "problem", text: `The deadline (${dl}) has passed and this application isn't marked submitted.` });
    if (!dl && grant.status !== "awarded" && grant.status !== "declined") out.push({ level: "check", text: "No deadline entered." });
    return out;
  }

  const grantName = g => [g.funder, g.program].filter(Boolean).join(" – ") || "Grant";

  /** The budget as rows for a table: [{ category, description, qty, unitCost, total, grant, match }] plus totals */
  function budgetRows(grant) {
    const order = CATEGORIES.map(c => c.id);
    const items = [...grant.items].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
    return items.map(it => ({ category: catOf(it.category).label, description: it.description, vendor: it.vendor, qty: num(it.qty), unitCost: num(it.unitCost), total: itemTotal(it), match: itemMatch(it), grant: round(itemTotal(it) - itemMatch(it)) }));
  }

  /** Plain-text budget table, ready to paste */
  function draftBudgetTable(grant) {
    const t = totals(grant);
    const lines = [`Budget: ${grantName(grant)}`, "", "Category | Item | Qty | Unit cost | Total | Requested | Match"];
    for (const r of budgetRows(grant)) lines.push(`${r.category} | ${r.description || "(no description)"}${r.vendor ? ` (${r.vendor})` : ""} | ${r.qty} | ${money(r.unitCost)} | ${money(r.total)} | ${money(r.grant)} | ${money(r.match)}`);
    lines.push("");
    for (const c of CATEGORIES) { const x = t.byCategory[c.id]; if (x) lines.push(`${c.label}: ${money(x.total)} (requested ${money(x.grant)}, match ${money(x.match)})`); }
    lines.push("", `Total project cost: ${money(t.total)}`, `Requested from ${grant.funder || "the funder"}: ${money(t.request)}`, `Applicant match: ${money(t.match)}`);
    if (t.required) lines.push(`Match required: ${money(t.required)}`);
    return lines.join("\n");
  }

  /** Budget narrative and justification: one paragraph per category, each item with its reason */
  function draftBudgetNarrative(caseData, grant) {
    const t = totals(grant);
    const p = data(caseData).project;
    const out = [`Budget narrative and justification: ${grantName(grant)}`, ""];
    out.push(`The total cost of ${p.title || "the project"} is ${money(t.total)}. We request ${money(t.request)}${grant.funder ? ` from ${grant.funder}` : ""} and will provide ${money(t.match)} as our match.`);
    for (const c of CATEGORIES) {
      const items = grant.items.filter(i => i.category === c.id);
      if (!items.length) continue;
      const x = t.byCategory[c.id];
      out.push("", `${c.label} (${money(x.total)}; requested ${money(x.grant)})`);
      for (const it of items) {
        const how = num(it.qty) !== 1 ? `${num(it.qty)} at ${money(num(it.unitCost))} each` : money(itemTotal(it));
        const parts = [`${it.description || c.label}: ${how}${it.vendor ? `, from ${it.vendor}` : ""}${it.quote ? ` (quote: ${it.quote})` : ""}.`];
        if (itemMatch(it)) parts.push(`We provide ${money(itemMatch(it))} of this.`);
        parts.push(it.why ? it.why : "[Say why the project needs this.]");
        out.push(`- ${parts.join(" ")}`);
      }
    }
    if (num(grant.indirectRate)) out.push("", `Indirect costs are figured at ${num(grant.indirectRate)}% of direct costs, as the funder allows.`);
    return out.join("\n");
  }

  function draftProjectSummary(caseData, grant) {
    const p = data(caseData).project, t = totals(grant);
    const blank = what => `[${what}]`;
    return [
      `Project summary: ${p.title || blank("project title")}`, "",
      p.need || blank("The problem or need, in two or three sentences"), "",
      `Goals: ${p.goals || blank("what the project will do")}`, "",
      `Outcomes we will measure: ${p.outcomes || blank("numbers you can report: acres, pounds, customers, hours saved")}`, "",
      `Timeline: ${p.timeline || blank("start, milestones and finish")}`, "",
      `Budget: ${money(t.total)} total; ${money(t.request)} requested${t.match ? `; ${money(t.match)} match` : ""}.`
    ].join("\n");
  }

  function draftNeedsStatement(caseData) {
    const p = data(caseData).project;
    return [
      "Statement of need", "",
      p.need || "[Describe the problem: who it affects, how big it is, and what it costs now. Use numbers where you have them.]", "",
      `What will change: ${p.goals || "[what the project does about it]"}`, "",
      `How we'll know: ${p.outcomes || "[the measures you'll report]"}`
    ].join("\n");
  }

  const DRAFTS = {
    "budget-table": { label: "Budget table", build: (c, g) => draftBudgetTable(g) },
    "budget-narrative": { label: "Budget narrative and justification", build: draftBudgetNarrative },
    "project-summary": { label: "Project summary", build: draftProjectSummary },
    "needs-statement": { label: "Statement of need", build: c => draftNeedsStatement(c) }
  };
  function draft(caseData, grant, kind) { const d = DRAFTS[kind]; return d ? d.build(caseData, grant) : ""; }

  /** Deadlines for the case's Deadlines list: applications not yet submitted */
  function deadlineEntries(caseData) {
    const d = caseData && caseData.plugins && caseData.plugins["grant-planner"];
    if (!d || !Array.isArray(d.grants)) return [];
    return d.grants.filter(g => isoOf(g.deadline)).map(g => ({
      id: g.id, title: `Grant application: ${grantName(g)}`, due: g.deadline, rule: "Funder's deadline (your entry)",
      done: g.status === "submitted" || g.status === "awarded" || g.status === "declined"
    }));
  }

  /** A short overview for the agent */
  function summary(caseData) {
    const d = data(caseData);
    return {
      project: d.project,
      grants: d.grants.map(g => {
        const t = totals(g);
        return { id: g.id, name: grantName(g), status: g.status, deadline: g.deadline, cap: g.cap, matchType: g.matchType, match: g.match, indirectRate: g.indirectRate,
          total: t.total, request: t.request, matchProvided: t.match, matchRequired: t.required,
          items: g.items.map(i => ({ id: i.id, category: i.category, description: i.description, qty: i.qty, unitCost: i.unitCost, total: itemTotal(i), matchShare: itemMatch(i), vendor: i.vendor, quote: i.quote, why: i.why })),
          flags: check(g).map(f => f.text) };
      })
    };
  }

  return {
    CATEGORIES, STATUSES, MATCH_TYPES, NOTICE, DRAFTS, money, num, data, addGrant, findGrant, updateGrant, removeGrant,
    addItem, updateItem, removeItem, copyItems, updateProject, itemTotal, itemMatch, totals, check, budgetRows, grantName,
    draft, draftBudgetTable, draftBudgetNarrative, draftProjectSummary, draftNeedsStatement, deadlineEntries, summary
  };
});
