// Grant planner plugin (#1064): budget math, checks against cap/match/indirect, drafts, deadlines, and the
// grant_planner agent tool loaded the way the page loads it.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const PluginManifest = require("../modules/plugin-manifest");
const AgentToolsLib = require("../modules/agent-tool-registry");
const DeadlineRules = require("../modules/deadline-rules");
const G = require("../plugins/grant-planner/grant-planner");
const F = require("../plugins/grant-planner/grant-files");
const CaseDocs = require("../modules/case-documents");

const DIR = path.join(__dirname, "..", "plugins", "grant-planner");

function farm() {
  const c = {};
  const g = G.addGrant(c, { funder: "State Dept of Agriculture", program: "Specialty Crop Block Grant", cap: 20000, matchType: "percent-total", match: 25, indirectRate: 10, deadline: "2099-03-01" });
  G.addItem(c, g.id, { category: "equipment", description: "Walk-in cooler 8x10", qty: 1, unitCost: 14000, matchShare: 3500, vendor: "CoolCo", quote: "Exhibit 3", why: "Keeps produce sellable for the Saturday market" });
  G.addItem(c, g.id, { category: "supplies", description: "Harvest crates", qty: 100, unitCost: 12.5, why: "" });
  G.addItem(c, g.id, { category: "indirect", description: "Bookkeeping", qty: 1, unitCost: 1500 });
  return { c, g: G.findGrant(c, g.id) };
}

test("the manifest is valid and says what the plugin adds", () => {
  const v = PluginManifest.validate(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepStrictEqual(v.errors, []);
  const d = PluginManifest.describe(v.plugin);
  assert.deepStrictEqual(d.adds, ["1 agent tool (grant_planner)", "1 panel (grant-planner)"]);
});

test("totals: by category, request, match and the required match", () => {
  const { g } = farm();
  const t = G.totals(g);
  assert.strictEqual(t.total, 16750);
  assert.strictEqual(t.match, 3500);
  assert.strictEqual(t.request, 13250);
  assert.strictEqual(t.required, 4187.5);
  assert.strictEqual(t.byCategory.equipment.grant, 10500);
  assert.strictEqual(t.byCategory.supplies.total, 1250);
  assert.strictEqual(t.indirectGrant, 1500);
  assert.strictEqual(t.directGrant, 11750);
  // The match on an item can't be more than the item
  assert.strictEqual(G.itemMatch({ qty: 1, unitCost: 100, matchShare: 500 }), 100);
});

test("checks: short match, indirect over the rate, no justification, over the cap", () => {
  const { c, g } = farm();
  const text = G.check(g, { today: "2099-01-01" }).map(f => f.text).join(" | ");
  assert.match(text, /short of the \$4,187\.50 required/);
  assert.match(text, /Indirect costs \(\$1,500\.00\) are over 10%/);
  assert.match(text, /Harvest crates/);
  assert.doesNotMatch(text, /cap/);
  G.updateGrant(c, g.id, { cap: 5000 });
  assert.match(G.check(g, { today: "2099-01-01" }).map(f => f.text).join(" "), /over the \$5,000\.00 cap/);
  // A passed deadline while drafting is flagged, not once it's submitted
  G.updateGrant(c, g.id, { status: "drafting" });
  assert.ok(G.check(g, { today: "2099-04-01" }).some(f => /deadline/i.test(f.text)));
  G.updateGrant(c, g.id, { status: "submitted" });
  assert.ok(!G.check(g, { today: "2099-04-01" }).some(f => /deadline .*passed|passed/i.test(f.text)));
});

test("drafts carry the numbers and the items", () => {
  const { c, g } = farm();
  G.updateProject(c, { title: "Cold storage", need: "Produce spoils before market day.", goals: "Store a week of harvest", outcomes: "Less waste", timeline: "Install by June" });
  const table = G.draft(c, g, "budget-table");
  assert.match(table, /Walk-in cooler 8x10/);
  assert.match(table, /16,750\.00/);
  const narr = G.draft(c, g, "budget-narrative");
  assert.match(narr, /Keeps produce sellable/);
  assert.match(G.draft(c, g, "project-summary"), /Cold storage/);
  assert.match(G.draft(c, g, "needs-statement"), /Produce spoils/);
  // Drafts are text to paste into the application, so the planning notice stays in the panel, not in them
  for (const k of Object.keys(G.DRAFTS)) assert.ok(G.draft(c, g, k).length > 100 && !G.draft(c, g, k).includes(G.NOTICE), k);
});

test("deadlines show in the deadline list through a plugin source, done once submitted", () => {
  const { c, g } = farm();
  DeadlineRules.addSource("grant-planner", x => G.deadlineEntries(x));
  try {
    const mine = DeadlineRules.list(c).filter(e => e.type === "plugin");
    assert.strictEqual(mine.length, 1);
    assert.match(mine[0].title, /Specialty Crop Block Grant/);
    assert.strictEqual(mine[0].due, "2099-03-01");
    assert.strictEqual(mine[0].done, false);
    G.updateGrant(c, g.id, { status: "awarded" });
    assert.strictEqual(DeadlineRules.list(c).find(e => e.type === "plugin").done, true);
  } finally { DeadlineRules.removeSource("grant-planner"); }
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.type === "plugin").length, 0);
});

/** Loads the plugin's scripts the way the page does, with stand-ins for the page's functions */
function loadPlugin(caseData) {
  const tools = AgentToolsLib.create();
  const added = { panels: [], deadlines: 0 };
  const OpenCasePlugins = { registerTool: def => tools.register(def), addPanel: p => added.panels.push(p.id), addDeadlines: () => { added.deadlines++; } };
  const ctx = { OpenCasePlugins, caseData, CaseDocs, console, saveCaseState: () => {}, renderDeadlines: () => {}, document: {}, navigator: {}, Promise };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  for (const f of manifest.scripts) vm.runInContext(fs.readFileSync(path.join(DIR, f), "utf8"), ctx, { filename: f });
  return { tools, added, ctx };
}

test("the grant_planner tool: add a grant, items, check and draft; edits are claimed", async () => {
  const caseData = {};
  const { tools, added } = loadPlugin(caseData);
  assert.deepStrictEqual(added.panels, ["grant-planner"]);
  assert.strictEqual(added.deadlines, 1);
  let claims = 0;
  const run = { mode: "agent", claimEdit: () => { claims++; return {}; } };
  assert.match((await tools.call("grant_planner", { action: "check" }, run)).result.error, /add_grant first/);
  const a = await tools.call("grant_planner", { action: "add_grant", fields: { funder: "USDA", program: "VAPG", cap: 1000 } }, run);
  assert.strictEqual(a.result.ok, true);
  const items = await tools.call("grant_planner", { action: "add_items", items: [{ category: "equipment", description: "Labeler", qty: 2, unitCost: 600, why: "Retail labels" }] }, run);
  assert.strictEqual(items.result.total, 1200);
  assert.ok(items.result.flags.some(f => /cap/.test(f)));
  const d = await tools.call("grant_planner", { action: "draft", grant: "vapg", kind: "budget-table" }, run);
  assert.match(d.result.text, /Labeler/);
  assert.strictEqual(claims, 2);
  assert.strictEqual(caseData.plugins["grant-planner"].grants.length, 1);
});

const NOTICE_PAGES = [
  { textExtract: "Specialty Crop Block Grant Program\nRequest for Applications\nApplications must be received by March 3, 2099 at 5 p.m." },
  { textExtract: "Award amounts: applicants may request up to $50,000 per project.\nA 25% cash or in-kind match of the total project cost is required.\nIndirect costs are limited to 8% of direct costs." },
  { textExtract: "Unallowable costs: used equipment; land purchases." }
];
const QUOTE_PAGES = [{ textExtract: "CoolCo Refrigeration\nQuote #4471 valid for 30 days\nQty Description Unit price Total\n1 Walk-in cooler 8x10 $12,400.00 $12,400.00\n1 Installation labor $1,800.00 $1,800.00\nSubtotal $14,200.00\nTax $0.00" }];

test("files: what a file is, pieces small enough for a small model, and the plain scan", () => {
  assert.strictEqual(F.guessRole("RFA_2099.pdf", NOTICE_PAGES[0].textExtract), "notice");
  assert.strictEqual(F.guessRole("cooler.pdf", QUOTE_PAGES[0].textExtract), "quote");
  assert.strictEqual(F.guessRole("letter.pdf", "We are pleased to inform you that your application was awarded"), "award");
  const pieces = F.chunks([{ textExtract: "a".repeat(5000) }, { textExtract: "b".repeat(5000) }, { textExtract: "c".repeat(5000) }], 9000);
  assert.ok(pieces.length >= 2 && pieces.every(p => p.text.length <= 9100));
  assert.match(pieces[0].text, /^\[Page 1\]/);
  const scan = Object.fromEntries(F.scanNotice(NOTICE_PAGES).map(f => [f.field, f]));
  assert.strictEqual(scan.deadline.value, "2099-03-03");
  assert.strictEqual(scan.deadline.page, 1);
  assert.strictEqual(scan.cap.value, 50000);
  assert.strictEqual(scan.match.value, 25);
  assert.strictEqual(scan.matchType.value, "percent-total");
  assert.strictEqual(scan.indirectRate.value, 8);
  const lines = F.scanQuote(QUOTE_PAGES, { vendor: "CoolCo" });
  assert.deepStrictEqual(lines.map(l => [l.description, l.qty, l.unitCost, l.category]), [["Walk-in cooler 8x10", 1, 12400, "equipment"], ["Installation labor", 1, 1800, "contractual"]]);
});

test("files: a model's readings of each piece merge, and accepting adds them with their page", () => {
  const reading = F.mergeNotice([
    { funder: "State Dept of Agriculture", program: "SCBG", deadline: { date: "2099-03-03", page: 1 }, cap: { amount: 50000, page: 2 }, matchType: "percent-total", match: { value: 25, page: 2 }, indirectRate: { percent: 0, page: 0 },
      eligibility: [{ text: "Farms in the state", page: 1 }], sections: [{ title: "Project narrative", limit: "500 words", page: 3 }], scoring: [{ criterion: "Impact", points: 30, page: 4 }], allowed: [], unallowed: ["Used equipment"], requirements: [{ text: "Attach a quote for equipment over $5,000", page: 3 }] },
    { funder: "", program: "", deadline: { date: "", page: 0 }, cap: { amount: 0, page: 0 }, matchType: "", match: { value: 0, page: 0 }, indirectRate: { percent: 8, page: 5 },
      eligibility: [], sections: [{ title: "project  narrative", limit: "", page: 6 }, { title: "Budget justification", limit: "", page: 6 }], scoring: [], allowed: ["Equipment"], unallowed: [], requirements: [] }
  ]);
  assert.deepStrictEqual(reading.fields.map(f => f.field), ["funder", "program", "deadline", "cap", "matchType", "match", "indirectRate"]);
  assert.strictEqual(reading.sections.length, 2);
  const c = {};
  const g = G.addGrant(c, {});
  const changed = F.applyNotice(g, reading, { fields: ["deadline", "cap", "match", "matchType"], sections: [0, 1], requirements: [0], unallowed: [0], scoring: [], eligibility: [0] }, { docLabel: "Exhibit 2" });
  assert.deepStrictEqual(changed.fields, ["deadline", "cap", "matchType", "match"]);
  assert.strictEqual(g.cap, 50000);
  assert.strictEqual(g.funder, "");
  assert.strictEqual(g.sources.cap, "Exhibit 2, p. 2");
  assert.strictEqual(g.sections[0].source, "Exhibit 2, p. 3");
  assert.match(F.changedText(changed), /4 details, 2 sections, 1 requirement, 1 eligibility rule, 1 cost not allowed/);
  // Accepting the same thing again adds nothing twice
  F.applyNotice(g, reading, "all");
  assert.strictEqual(g.sections.length, 2);
  // What the notice asks for feeds the checks and the checklist
  G.addItem(c, g.id, { category: "equipment", description: "Used tractor", qty: 1, unitCost: 9000, quote: "Exhibit 3", why: "x" });
  g.sections[0].text = "word ".repeat(520);
  const flags = G.check(g, { today: "2099-01-01" }).map(f => f.text).join(" | ");
  assert.match(flags, /"Used tractor" may be a cost the notice doesn't allow/);
  assert.match(flags, /1 of the notice's requirement not checked off/);
  assert.match(flags, /"Project narrative" is 520 words, over its 500-word limit/);
  assert.match(G.draft(c, g, "checklist"), /\[ \] Project narrative \(500 words\) \(Exhibit 2, p\. 3\)/);
});

test("the tool reads a grant's notice and quote from the case documents (plain scan without AI) and adds what's accepted", async () => {
  const caseData = { documents: [] };
  CaseDocs.add(caseData, { name: "rfa.pdf", pages: NOTICE_PAGES }, "exhibit");
  CaseDocs.add(caseData, { name: "coolco-quote.pdf", pages: QUOTE_PAGES }, "exhibit");
  const { tools } = loadPlugin(caseData);
  let claims = 0;
  const run = { mode: "agent", claimEdit: () => { claims++; return {}; } };
  await tools.call("grant_planner", { action: "add_grant", fields: { funder: "State Dept of Agriculture" } }, run);
  const at = await tools.call("grant_planner", { action: "attach_file", file: "rfa" }, run);
  assert.strictEqual(at.result.role, "notice");
  const read = await tools.call("grant_planner", { action: "read_file", file: "rfa" }, run);
  assert.strictEqual(read.result.via, "scan");
  assert.ok(read.result.found.fields.some(f => f.field === "cap" && f.value === 50000));
  const before = claims;
  const acc = await tools.call("grant_planner", { action: "accept_reading" }, run);
  assert.strictEqual(claims, before + 1);
  assert.match(acc.result.text, /Added \d details/);
  const g = caseData.plugins["grant-planner"].grants[0];
  assert.strictEqual(g.deadline, "2099-03-03");
  assert.strictEqual(g.indirectRate, 8);
  assert.match(g.sources.cap, /p\. 2/);
  // A quote not yet on the grant: read_file attaches it, and accept adds its lines with the quote's label
  const q = await tools.call("grant_planner", { action: "read_file", file: "coolco", accept: true }, run);
  assert.match(q.result.text, /Added 2 budget lines/);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(g.items.map(i => [i.description, i.unitCost, i.quote]))), [["Walk-in cooler 8x10", 12400, "Exhibit 2"], ["Installation labor", 1800, "Exhibit 2"]]);
  assert.match((await tools.call("grant_planner", { action: "update_section", section: "Project narrative", text: "We will store produce." }, run)).result.status, /drafted/);
  assert.strictEqual((await tools.call("grant_planner", { action: "read_file", file: "nothing-like-this" }, run)).result.error, 'No document "nothing-like-this" in the case.');
});
