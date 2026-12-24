// Works out what belongs to each pack (modules/packs.js) and writes modules/pack-map.js: the windows a pack's menu
// items open and the agent tools that go with those windows. Run `npm run packs` after adding a tool to a pack's
// part of the menus; test/packs.test.js fails when the written map is out of date.
//
// A pack names where its buttons are (the Situations launcher, or menu headings); each button's onclick names a
// function, the module that defines it is open-<feature>.js, and agent-tool-<feature>.js registers its tools.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const Packs = require("../modules/packs");

/** [{ menu, heading, fn, title }] for every button in the menus and the Situations launcher, in page order */
function buttons(html) {
  const out = [];
  let menu = "", heading = "";
  for (const line of html.split("\n")) {
    let m = line.match(/<summary class="btn[^"]*"[^>]*>([^<]+)/);
    if (m) { menu = m[1].replace(/&amp;/g, "&").trim(); heading = ""; }
    m = line.match(/class="menu-heading[^"]*"[^>]*>([^<]+)/);
    if (m) heading = m[1].replace(/&amp;/g, "&").trim();
    if (/class="menu-divider"/.test(line)) heading = "";
    if (/id="situationLibrary"/.test(line)) { menu = "Situations"; heading = ""; }
    m = line.match(/slib-topic-title[^>]*>([^<]+)/);
    if (m) heading = m[1].replace(/&amp;/g, "&").trim();
    m = line.match(/class="menu-item[^"]*"[^>]*onclick="(\w+)\(/) || line.match(/onclick="(\w+)\([^"]*"[^>]*class="menu-item/);
    if (m && menu) out.push({ menu, heading, fn: m[1] });
  }
  return out;
}

/** function name → the module file that defines window.<fn> */
function definers(dir) {
  const map = new Map();
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".js"))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of text.matchAll(/^window\.(\w+) = (?:async )?function/gm)) if (!map.has(m[1])) map.set(m[1], f);
  }
  return map;
}

function toolsOf(dir, feature) {
  const out = [];
  for (const f of [`agent-tool-${feature}.js`, `agent-tool-${feature}s.js`, `agent-tool-${feature.replace(/s$/, "")}.js`]) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, "utf8");
    for (const m of text.matchAll(/(?:AgentTools\.register|register)\(\{\s*name: "(\w+)"/g)) out.push(m[1]);
    for (const m of text.matchAll(/^\s*name: "(\w+)",\s*$/gm)) out.push(m[1]);
  }
  return [...new Set(out)];
}

function build() {
  const dir = path.join(ROOT, "modules");
  const all = buttons(fs.readFileSync(path.join(ROOT, "opencase.html"), "utf8"));
  const def = definers(dir);
  const map = {};
  const inPack = (pack, b) => pack.where.some(w => w.menu === b.menu && (!w.heading || w.heading === b.heading));
  // A window that also has a button outside every pack belongs to the core, wherever else it is listed
  const core = new Set([...all.filter(b => !Packs.PACKS.some(p => inPack(p, b))).map(b => b.fn), ...(Packs.CORE_OPENS || [])]);
  for (const pack of Packs.PACKS) {
    const mine = all.filter(b => inPack(pack, b) && !core.has(b.fn));
    const opens = [...new Set(mine.map(b => b.fn))].sort();
    const tools = new Set();
    for (const fn of opens) {
      const file = def.get(fn);
      if (!file) continue;
      toolsOf(dir, file.replace(/^open-/, "").replace(/\.js$/, "")).forEach(t => tools.add(t));
    }
    (pack.tools || []).forEach(t => tools.add(t));
    map[pack.id] = { opens, tools: [...tools].sort() };
  }
  return map;
}

function fileText(map) {
  return `// Written by \`npm run packs\` (dev tools/pack-map.js): the windows and agent tools of each pack. Don't edit by hand.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PackMap = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return ${JSON.stringify(map, null, 1).replace(/\n\s+"/g, ' "').replace(/\n\s*\]/g, " ]").replace(/\n\s*\}/g, " }").replace(/\{ "(\w[\w-]*)": \{/g, '{\n    "$1": {').replace(/\}, "(\w[\w-]*)": \{/g, '},\n    "$1": {').replace(/ \} \}$/, " }\n  }")};
});
`;
}

module.exports = { buttons, build, fileText };

if (require.main === module) {
  const map = build();
  fs.writeFileSync(path.join(ROOT, "modules", "pack-map.js"), fileText(map));
  for (const [id, m] of Object.entries(map)) console.log(`${id}: ${m.opens.length} windows, ${m.tools.length} agent tools`);
}
