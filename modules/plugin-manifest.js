// Plugins (issue #314): a plugin is a folder with a plugin.json manifest and the scripts and styles it names. This
// module checks a manifest and describes what the plugin adds and what it can reach, for the Plugins window and the
// server. Scripts run in the page like built-in modules: agent tools go through AgentTools.register (so edit tools
// claim edits and are covered by Undo), jurisdictions through Jurisdictions.addJurisdiction and templates through
// DocTemplates.addTemplate. A plugin keeps its case data under caseData.plugins[<id>], which stays when it is off.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PluginManifest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ID = /^[a-z0-9][a-z0-9-]{1,47}$/;
  const FILE = /^(?!.*\.\.)(?!\/)[A-Za-z0-9_\-./]{1,120}$/;
  const ADDS = ["tools", "jurisdictions", "templates", "forms", "panels"];
  // What a plugin can reach, as the user sees it before turning it on
  const ACCESS = {
    "case-read": "Reads the open case",
    "case-edit": "Changes the case, through tools that are counted and undone like built-in ones",
    "ai": "Sends case text to your AI model",
    "network": "Connects to the internet"
  };
  const MAX_FILES = 40, MAX_BYTES = 2 * 1024 * 1024;

  /** { ok, errors, plugin } — plugin is the cleaned manifest */
  function validate(raw) {
    const errors = [];
    let m = raw;
    if (typeof m === "string") { try { m = JSON.parse(m); } catch { return { ok: false, errors: ["plugin.json isn't valid JSON."], plugin: null }; } }
    if (!m || typeof m !== "object" || Array.isArray(m)) return { ok: false, errors: ["plugin.json must be an object."], plugin: null };
    const id = str(m.id).toLowerCase();
    if (!ID.test(id)) errors.push("id must be 2–48 lowercase letters, numbers or dashes.");
    if (!str(m.name)) errors.push("name is missing.");
    const files = key => (Array.isArray(m[key]) ? m[key] : m[key] ? [m[key]] : []).map(str);
    const scripts = files("scripts"), styles = files("styles");
    if (!scripts.length) errors.push("scripts must list at least one .js file.");
    for (const f of scripts) if (!FILE.test(f) || !/\.js$/i.test(f)) errors.push(`scripts: "${f}" must be a .js file inside the plugin folder.`);
    for (const f of styles) if (!FILE.test(f) || !/\.css$/i.test(f)) errors.push(`styles: "${f}" must be a .css file inside the plugin folder.`);
    if (scripts.length + styles.length > MAX_FILES) errors.push(`A plugin can have at most ${MAX_FILES} files.`);
    const adds = {};
    for (const k of ADDS) adds[k] = (Array.isArray(m.adds && m.adds[k]) ? m.adds[k] : []).map(str).filter(Boolean).slice(0, 50);
    const access = (Array.isArray(m.access) ? m.access : []).map(str);
    for (const a of access) if (!ACCESS[a]) errors.push(`access: "${a}" isn't one of ${Object.keys(ACCESS).join(", ")}.`);
    const hosts = (Array.isArray(m.hosts) ? m.hosts : []).map(h => str(h).toLowerCase()).filter(Boolean);
    if (hosts.length && !access.includes("network")) errors.push(`hosts are listed but access doesn't include "network".`);
    if (adds.tools.some(t => !/^[a-z][a-z0-9_]{1,63}$/.test(t))) errors.push("adds.tools must be snake_case tool names.");
    const plugin = {
      id, name: str(m.name).slice(0, 80), version: str(m.version).slice(0, 20) || "0.0.0",
      description: str(m.description).slice(0, 500), author: str(m.author).slice(0, 80), homepage: /^https?:\/\//.test(str(m.homepage)) ? str(m.homepage) : "",
      scripts, styles, adds, access: [...new Set(access)].filter(a => ACCESS[a]), hosts
    };
    return { ok: errors.length === 0, errors, plugin };
  }

  /** Lines for the Plugins window: what it adds and what it can access */
  function describe(plugin) {
    const adds = [];
    const n = (k, one, many) => { const c = (plugin.adds[k] || []).length; if (c) adds.push(`${c} ${c === 1 ? one : many} (${plugin.adds[k].join(", ")})`); };
    n("tools", "agent tool", "agent tools"); n("jurisdictions", "jurisdiction", "jurisdictions"); n("templates", "template", "templates"); n("forms", "form", "forms"); n("panels", "panel", "panels");
    const access = plugin.access.map(a => a === "network" && plugin.hosts.length ? `${ACCESS[a]}: ${plugin.hosts.join(", ")}` : ACCESS[a]);
    return { adds, access: access.length ? access : ["Nothing beyond its own page code"] };
  }

  /**
   * Checks files offered for install ({ path, text }[], paths relative to the plugin folder): the manifest and the
   * files it names, nothing else. Returns { ok, errors, plugin, files } with only the named files.
   */
  function checkInstall(files) {
    const byPath = new Map((files || []).map(f => [str(f.path).replace(/\\/g, "/").replace(/^\.\//, ""), String(f.text == null ? "" : f.text)]));
    if (!byPath.has("plugin.json")) return { ok: false, errors: ["There's no plugin.json in the plugin's folder."], plugin: null, files: [] };
    const v = validate(byPath.get("plugin.json"));
    if (!v.ok) return { ...v, files: [] };
    const named = [...v.plugin.scripts, ...v.plugin.styles];
    const errors = named.filter(p => !byPath.has(p)).map(p => `${p} is named in plugin.json but isn't in the folder.`);
    const out = [{ path: "plugin.json", text: byPath.get("plugin.json") }, ...named.filter(p => byPath.has(p)).map(p => ({ path: p, text: byPath.get(p) }))];
    const total = out.reduce((s, f) => s + f.text.length, 0);
    if (total > MAX_BYTES) errors.push("The plugin is larger than 2 MB.");
    return { ok: errors.length === 0, errors, plugin: v.plugin, files: errors.length ? [] : out };
  }

  /** The files to fetch for an install from a web address: the folder the plugin.json is in */
  function urlsFor(manifestUrl, plugin) {
    const base = new URL(".", manifestUrl);
    return [...plugin.scripts, ...plugin.styles].map(p => ({ path: p, url: new URL(p, base).href }));
  }

  return { ID, ACCESS, ADDS, MAX_BYTES, validate, describe, checkInstall, urlsFor };
});
