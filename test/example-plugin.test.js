// The example plugin (plugins/example-word-count) loads through OpenCasePlugins like it does in the page, its tool
// counts words, and its template renders; plugin-manifest checks manifests and installs.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const PluginManifest = require("../modules/plugin-manifest");
const AgentToolsLib = require("../modules/agent-tool-registry");
const DocTemplates = require("../modules/doc-templates");
const Jurisdictions = require("../modules/jurisdictions");
const CaseDocs = require("../modules/case-documents");

const DIR = path.join(__dirname, "..", "plugins", "example-word-count");

function loadExample(caseData) {
  const tools = AgentToolsLib.create();
  const added = { tools: [], templates: [] };
  const OpenCasePlugins = {
    registerTool: def => { const t = tools.register(def); added.tools.push(t.name); return t; },
    addTemplate: def => { const r = DocTemplates.addTemplate(def, { plugin: "example-word-count" }); if (r.error) throw new Error(r.error); added.templates.push(r.template.id); return r.template; }
  };
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  for (const f of manifest.scripts) vm.runInNewContext(fs.readFileSync(path.join(DIR, f), "utf8"), { OpenCasePlugins, CaseDocs, caseData, console }, { filename: f });
  return { tools, added, manifest };
}

test("the example plugin's manifest is valid and says what it adds", () => {
  const v = PluginManifest.validate(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepStrictEqual(v.errors, []);
  const d = PluginManifest.describe(v.plugin);
  assert.deepStrictEqual(d.adds, ["1 agent tool (count_words)", "1 template (example-cover-letter)"]);
  assert.deepStrictEqual(d.access, ["Reads the open case"]);
});

test("the example plugin's tool counts words and its template renders", async () => {
  const caseData = { documents: [] };
  CaseDocs.add(caseData, { name: "lease.pdf", pages: [{ textExtract: "The tenant shall pay rent." }, { textExtract: "Signed, Ann Lee" }] }, "exhibit");
  const { tools, added, manifest } = loadExample(caseData);
  assert.deepStrictEqual(added.tools, manifest.adds.tools);
  assert.deepStrictEqual(added.templates, manifest.adds.templates);
  const out = await tools.call("count_words", { label: "exhibit 1" }, { mode: "ask" });
  assert.strictEqual(out.result.total, 8);
  assert.strictEqual(out.result.documents[0].pages, 2);
  assert.match((await tools.call("count_words", { label: "Exhibit 9" }, { mode: "ask" })).result.error, /No document/);
  const html = DocTemplates.render(DocTemplates.get("example-cover-letter"), { plaintiff: "Ann" }, { inputs: { to: "Ms. Ray", papers: "Answer" } }, {});
  assert.match(html, /Dear Ms\. Ray,/);
  assert.match(html, /Enclosed please find: Answer\./);
  assert.match(DocTemplates.addTemplate(DocTemplates.get("example-cover-letter")).error, /already/);
});

test("manifests: bad ones are refused with reasons", () => {
  const bad = PluginManifest.validate({ id: "X", scripts: ["../evil.js", "a.txt"], access: ["everything"], hosts: ["x.com"] });
  assert.strictEqual(bad.ok, false);
  const text = bad.errors.join(" | ");
  for (const re of [/id must/, /name is missing/, /\.\.\/evil\.js/, /a\.txt/, /everything/, /hosts are listed/]) assert.match(text, re);
  assert.strictEqual(PluginManifest.validate("{nope").errors[0], "plugin.json isn't valid JSON.");
});

test("an install keeps only the manifest and the files it names", () => {
  const manifest = JSON.stringify({ id: "demo", name: "Demo", scripts: ["a.js"], styles: ["s.css"] });
  const ok = PluginManifest.checkInstall([{ path: "plugin.json", text: manifest }, { path: "a.js", text: "1" }, { path: "./s.css", text: "" }, { path: "notes.txt", text: "x" }]);
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual(ok.files.map(f => f.path), ["plugin.json", "a.js", "s.css"]);
  const missing = PluginManifest.checkInstall([{ path: "plugin.json", text: manifest }]);
  assert.match(missing.errors.join(" "), /a\.js is named/);
  assert.match(PluginManifest.checkInstall([]).errors[0], /no plugin\.json/);
  assert.deepStrictEqual(PluginManifest.urlsFor("https://x.org/p/plugin.json", ok.plugin).map(u => u.url), ["https://x.org/p/a.js", "https://x.org/p/s.css"]);
});

test("a plugin jurisdiction copies a base and its own rule values start unchecked", () => {
  const r = Jurisdictions.addJurisdiction({ id: "ZZ", name: "Zedland", base: "GA", rules: { answer: { days: 20, cite: "Z. R. Civ. P. 12" } } }, { plugin: "demo" });
  assert.ok(!r.error, r.error);
  assert.strictEqual(Jurisdictions.find("ZZ").name, "Zedland");
  assert.strictEqual(Jurisdictions.isChecked(Jurisdictions.find("ZZ"), "answer"), false);
  assert.ok(Jurisdictions.list().some(j => j.id === "ZZ"));
  assert.match(Jurisdictions.addJurisdiction({ id: "GA", name: "x" }).error, /already/);
  assert.match(Jurisdictions.addJurisdiction({ id: "QQ", name: "Q" }).error, /courtTypes/);
});
