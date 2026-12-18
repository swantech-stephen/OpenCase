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

test("the grant_planner tool: add a grant, items, check and draft; edits are claimed", async () => {
  const caseData = {};
  const tools = AgentToolsLib.create();
  const added = { panels: [], deadlines: 0 };
  const OpenCasePlugins = {
    registerTool: def => tools.register(def),
    addPanel: p => added.panels.push(p.id),
    addDeadlines: () => { added.deadlines++; }
  };
  const ctx = { OpenCasePlugins, GrantPlanner: G, caseData, console, saveCaseState: () => {}, renderDeadlines: () => {}, document: {}, navigator: {}, window: {} };
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  vm.runInNewContext(fs.readFileSync(path.join(DIR, manifest.scripts[1]), "utf8"), ctx, { filename: manifest.scripts[1] });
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
