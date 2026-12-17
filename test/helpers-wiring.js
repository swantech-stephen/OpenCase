// Wiring check for situation panels (#950): for each kind in case-kinds.js, where its panel, menu item, Spanish
// strings, agent tool, skill, router case, shared module and deadline hook are, and what's missing.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const AGGREGATORS = ["deadline-rules.js", "case-kinds.js", "case-context.js", "agent-context.js", "case-search.js", "case-merge.js", "case-backup.js", "demo-cases.js"];

function wiring() {
  const { KINDS } = require("../modules/case-kinds");
  const Skills = require("../modules/agent-skills");
  const html = read("opencase.html"), index = read("modules/index.js"), agents = read("AGENTS.md"), deadlines = read("modules/deadline-rules.js");
  const es = require("../modules/strings-es");
  const esMap = es.STRINGS || es.strings || es.ES || es;
  const has = k => Object.prototype.hasOwnProperty.call(esMap, k) || JSON.stringify(esMap).includes(JSON.stringify(k) + ":");
  const router = JSON.parse(read("test/fixtures/router-cases.json"));
  const routerCases = Array.isArray(router) ? router : router.cases || [];
  const skills = Skills.list();
  const files = fs.readdirSync(path.join(root, "modules")).filter(f => f.endsWith(".js"));
  const src = Object.fromEntries(files.map(f => [f, read(`modules/${f}`)]));
  const imported = f => index.includes(`"./${f}"`) || index.includes(`'./${f}'`);
  const unesc = s => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  return KINDS.map(k => {
    const row = { id: k.id, open: k.open, missing: [] };
    const file = files.find(f => new RegExp(`^window\\.${k.open}\\s*=`, "m").test(src[f]));
    if (!file) row.missing.push("open function");
    else if (!imported(file)) row.missing.push(`${file} not in index.js`);
    const btn = html.match(new RegExp(`onclick="${k.open}\\([^"]*\\)"[^>]*>\\s*<span class="menu-item-title">([^<]*)</span>(?:\\s*<span class="menu-item-desc">([^<]*)</span>)?`));
    if (!btn) row.missing.push("menu button");
    else {
      if (!has(unesc(btn[1]))) row.missing.push("Spanish title");
      if (btn[2] && !has(unesc(btn[2]))) row.missing.push("Spanish description");
    }
    // the panel's own agent tool: agent-tool-<name>.js next to open-<name>.js
    const base = file && file.startsWith("open-") ? file.slice(5) : "";
    const toolFile = base && files.includes(`agent-tool-${base}`) ? `agent-tool-${base}` : "";
    const tool = toolFile ? ((src[toolFile].match(/name:\s*"([a-z0-9_]+)"/) || [])[1] || "") : "";
    row.tool = tool;
    if (!tool) row.missing.push("agent tool");
    else {
      if (!imported(toolFile)) row.missing.push(`${toolFile} not in index.js`);
      if (!skills.some(s => (s.tools || []).includes(tool))) row.missing.push("skill");
      if (!routerCases.some(c => (c.tools || []).includes(tool))) row.missing.push("router case");
    }
    // the shared module that keeps caseData[k.data]
    // (deadline-rules.js and the other cross-panel modules mention every key, so they don't count)
    const keeps = f => !AGGREGATORS.includes(f) && !f.startsWith("open-") && !f.startsWith("agent-tool-") && /module\.exports/.test(src[f]) && src[f].includes(`caseData.${k.data}`);
    const shared = !k.data ? "" : base && files.includes(base) && keeps(base) ? base : files.find(keeps) || "";
    row.shared = shared || "";
    if (k.data && !shared) row.missing.push("shared module");
    else if (shared) {
      if (!imported(shared)) row.missing.push(`${shared} not in index.js`);
      if (!agents.includes("`" + shared + "`")) row.missing.push(`${shared} not in AGENTS.md`);
      if (/function deadlineEntries/.test(src[shared]) && !deadlines.includes(`require("./${shared.replace(/\.js$/, "")}")`)) row.missing.push("deadline hook");
    }
    return row;
  });
}
module.exports = { wiring };
if (require.main === module) {
  const rows = wiring(), bad = rows.filter(r => r.missing.length);
  bad.forEach(r => console.log(`${r.id.padEnd(16)} ${r.open.padEnd(28)} ${r.missing.join(", ")}`));
  console.log(`${bad.length} of ${rows.length} kinds have something missing`);
}
