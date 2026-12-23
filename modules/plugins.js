// Plugins (issue #314): loads the enabled plugins' styles and scripts after the app has started, and the Plugins
// window (Case → Plugins) that lists them with what each adds and can access, turns them on or off, installs one from
// a folder or a web address, and removes one. The manifest checks are in plugin-manifest.js; the server keeps the files.
//
// A plugin script runs in the page like a built-in module and uses OpenCasePlugins to add things, so each addition
// is recorded against the plugin:
//   OpenCasePlugins.registerTool({ name, description, parameters, edits, guide, run })  → AgentTools.register
//   OpenCasePlugins.addJurisdiction({ id, name, base, rules })                          → Jurisdictions.addJurisdiction
//   OpenCasePlugins.addTemplate({ id, phase, title, format, sections })                  → DocTemplates.addTemplate
//   OpenCasePlugins.addPanel({ id, title, description, open })                          → a button under Case → More (and in search)
//   OpenCasePlugins.addDeadlines(fn)   → fn(caseData) returns [{ id, title, due, rule?, done? }] for the Deadlines list
//   OpenCasePlugins.data()  → this plugin's own object in the case (caseData.plugins[id]), kept when it is turned off
const plEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.OpenCasePlugins = window.OpenCasePlugins || {
  current: "",
  loaded: {},   // id → { tools: [], jurisdictions: [], templates: [], errors: [] }
  record(kind, name) { const l = this.loaded[this.current]; if (l) l[kind].push(name); },
  registerTool(def) {
    const t = AgentTools.register(def);
    this.record("tools", t.name);
    return t;
  },
  addJurisdiction(def) {
    const r = Jurisdictions.addJurisdiction(def, { plugin: this.current });
    if (r.error) throw new Error(r.error);
    this.record("jurisdictions", r.jurisdiction.id);
    return r.jurisdiction;
  },
  addTemplate(def) {
    const r = DocTemplates.addTemplate(def, { plugin: this.current });
    if (r.error) throw new Error(r.error);
    this.record("templates", r.template.id);
    return r.template;
  },
  panels: [],
  addPanel(def) {
    const id = String(def && def.id || "").trim();
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(id) || !def.title || typeof def.open !== "function") throw new Error("addPanel needs an id, a title and an open function.");
    if (this.panels.some(p => p.id === id)) throw new Error(`A panel ${id} is already added.`);
    const panel = { id, title: String(def.title), description: String(def.description || ""), open: def.open, plugin: this.current };
    this.panels.push(panel);
    this.record("panels", id);
    window.renderPluginPanels?.();
    return panel;
  },
  addDeadlines(fn) {
    const id = this.current || "plugin";
    DeadlineRules.addSource(id, fn);
    window.renderDeadlines?.();
  },
  openPanel(id) { const p = this.panels.find(x => x.id === id); if (p) p.open(); return !!p; },
  data(id = this.current) {
    if (!caseData.plugins || typeof caseData.plugins !== "object") caseData.plugins = {};
    if (!caseData.plugins[id] || typeof caseData.plugins[id] !== "object") caseData.plugins[id] = {};
    return caseData.plugins[id];
  }
};

const plLoadTag = (tag, attrs) => new Promise((resolve, reject) => {
  const el = document.createElement(tag);
  Object.assign(el, attrs);
  el.onload = () => resolve();
  el.onerror = () => reject(new Error(`${attrs.src || attrs.href} didn't load`));
  document.head.appendChild(el);
});

/** Loads every enabled plugin once: { id: { tools, jurisdictions, templates, errors } } */
window.loadPlugins = async function loadPlugins() {
  let list = [];
  if (window.STATIC_DEMO) return OpenCasePlugins.loaded;  // no server behind the GitHub Pages demo
  try {
    const res = await fetch("/api/plugins", { credentials: "same-origin" });
    if (!res.ok) return OpenCasePlugins.loaded;
    list = (await res.json()).plugins || [];
  } catch { return OpenCasePlugins.loaded; }
  for (const p of list.filter(x => x.enabled && !OpenCasePlugins.loaded[x.id])) {
    const entry = OpenCasePlugins.loaded[p.id] = { tools: [], jurisdictions: [], templates: [], panels: [], errors: [] };
    OpenCasePlugins.current = p.id;
    const errorsBefore = [];
    const onError = ev => { if (String(ev.filename || "").includes(`/plugins/${p.id}/`)) errorsBefore.push(ev.message); };
    window.addEventListener("error", onError);
    try {
      for (const f of p.styles) await plLoadTag("link", { rel: "stylesheet", href: `/plugins/${encodeURIComponent(p.id)}/${f}` });
      for (const f of p.scripts) await plLoadTag("script", { src: `/plugins/${encodeURIComponent(p.id)}/${f}`, async: false });
    } catch (err) { entry.errors.push(err.message); }
    window.removeEventListener("error", onError);
    entry.errors.push(...errorsBefore);
    OpenCasePlugins.current = "";
    if (entry.errors.length) console.warn(`Plugin ${p.id}:`, entry.errors.join("; "));
  }
  return OpenCasePlugins.loaded;
};

/** The plugins' panels, as buttons under Case → More (the search box finds them there too) */
window.renderPluginPanels = function renderPluginPanels() {
  const box = document.getElementById("pluginPanelsMenu");
  if (!box) return;
  box.innerHTML = OpenCasePlugins.panels.map(p => `<button type="button" class="menu-item" data-plugin-panel="${plEsc(p.id)}"><span class="menu-item-title">${plEsc(p.title)}</span>${p.description ? `<span class="menu-item-desc">${plEsc(p.description)}</span>` : ""}</button>`).join("");
  box.querySelectorAll("[data-plugin-panel]").forEach(b => b.addEventListener("click", () => OpenCasePlugins.openPanel(b.dataset.pluginPanel)));
};

async function plApi(method, url, body) {
  const res = await fetch(url, { method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `HTTP ${res.status}`); err.data = data; throw err; }
  return data;
}

/** Turns a plugin on or off (takes effect when the page reloads; its case data stays either way) */
window.setPluginEnabled = (id, enabled) => plApi("PUT", `/api/plugins/${encodeURIComponent(id)}`, { enabled: !!enabled });

/** Installs a plugin from a picked folder's files, or from the https address of its plugin.json */
window.installPlugin = async function installPlugin({ files = null, url = "", replace = false } = {}) {
  let list = null;
  if (files) {
    list = [];
    for (const f of [...files]) {
      const rel = String(f.webkitRelativePath || f.name).split("/").slice(f.webkitRelativePath ? 1 : 0).join("/");
      if (/\.(json|js|css)$/i.test(rel) && f.size < PluginManifest.MAX_BYTES) list.push({ path: rel, text: await f.text() });
    }
    const check = PluginManifest.checkInstall(list);
    if (!check.ok) throw new Error(check.errors.join(" "));
    list = check.files;
  }
  return plApi("POST", "/api/plugins", list ? { files: list, replace } : { url, replace });
};

window.removePlugin = id => plApi("DELETE", `/api/plugins/${encodeURIComponent(id)}`);

function plCardHtml(p, canManage) {
  const loaded = OpenCasePlugins.loaded[p.id];
  const d = p.describe;
  const state = !p.ok ? `<span class="pl-badge is-bad">Can't load</span>`
    : loaded && loaded.errors.length ? `<span class="pl-badge is-bad">Errors</span>`
    : p.enabled && loaded ? `<span class="pl-badge is-on">On</span>`
    : p.enabled ? `<span class="pl-badge">On after reload</span>` : loaded ? `<span class="pl-badge">Off after reload</span>` : `<span class="pl-badge">Off</span>`;
  return `<article class="pl-card" data-plugin="${plEsc(p.id)}">
    <header><strong>${plEsc(p.name)}</strong> <span class="pl-meta">${plEsc(p.version || "")}${p.author ? ` · ${plEsc(p.author)}` : ""}</span> ${state}</header>
    ${p.description ? `<p>${plEsc(p.description)}</p>` : ""}
    ${p.ok ? `<p class="pl-line"><span>Adds:</span> ${d.adds.length ? d.adds.map(plEsc).join("; ") : "nothing listed"}</p>
      <p class="pl-line"><span>Can:</span> ${d.access.map(plEsc).join("; ")}</p>` : `<p class="pl-error">${p.errors.map(plEsc).join(" ")}</p>`}
    ${loaded && loaded.errors.length ? `<p class="pl-error">${loaded.errors.map(plEsc).join(" ")}</p>` : ""}
    ${canManage ? `<div class="pl-actions">
      ${p.ok ? `<label class="pl-toggle"><input type="checkbox" data-pl="toggle" ${p.enabled ? "checked" : ""}> Turned on</label>` : ""}
      <button type="button" class="btn btn-small" data-pl="remove">Remove</button></div>` : ""}
  </article>`;
}

/** The Plugins window */
window.openPlugins = async function openPlugins() {
  const wrap = document.createElement("div");
  wrap.className = "plugins-panel";
  let data = { plugins: [], canManage: false, folder: "" };
  let changed = false;
  const draw = async () => {
    if (window.IS_DEMO) { wrap.innerHTML = `<p class="field-hint">Plugins add agent tools, jurisdictions and document templates made by others. They are installed into SuperSuit running on your own computer, so the demo, which runs only in this browser tab, has none. <code>docs/PLUGINS.md</code> says how to write one.</p>`; return; }
    try { data = await plApi("GET", "/api/plugins"); } catch (err) { wrap.innerHTML = `<p class="pl-error">${plEsc(err.message)}</p>`; return; }
    wrap.innerHTML = `
      <p class="field-hint">Plugins add agent tools, jurisdictions and document templates made by others. They run inside SuperSuit with the same access as its own features, so only turn on plugins from people you trust. Turning one off keeps anything it added to your case.</p>
      <div class="pl-list">${data.plugins.length ? data.plugins.map(p => plCardHtml(p, data.canManage)).join("") : `<p>No plugins are installed.</p>`}</div>
      ${changed ? `<p class="pl-reload">Reload SuperSuit to finish the change. <button type="button" class="btn btn-small btn-primary" data-pl="reload">Reload now</button></p>` : ""}
      ${data.canManage ? `<section class="pl-install"><h3>Install a plugin</h3>
        <p class="field-hint">A new plugin starts turned off. Plugins live in ${plEsc(data.folder)}.</p>
        <div class="pl-row"><button type="button" class="btn" data-pl="pick-folder">From a folder…</button>
        <input type="file" id="plFolderInput" hidden webkitdirectory multiple></div>
        <div class="pl-row"><input type="url" class="pl-url" placeholder="https://…/plugin.json" aria-label="Web address of the plugin.json"><button type="button" class="btn" data-pl="install-url">Install from the web</button></div>
      </section>` : `<p class="field-hint">Installing and turning plugins on or off is done on the computer SuperSuit runs on, or by an admin.</p>`}
      <p class="pl-status" role="status" aria-live="polite"></p>`;
    wrap.querySelector("#plFolderInput")?.addEventListener("change", async e => {
      if (!e.target.files?.length) return;
      await install({ files: e.target.files });
      e.target.value = "";
    });
  };
  const status = m => { const el = wrap.querySelector(".pl-status"); if (el) el.textContent = m; };
  const install = async args => {
    try {
      let r;
      try { r = await installPlugin(args); }
      catch (err) {
        if (!err.data?.exists || !confirm(`${err.message} Replace it with this copy?`)) throw err;
        r = await installPlugin({ ...args, replace: true });
      }
      changed = changed || r.enabled;
      await draw();
      status(`Installed ${r.plugin.name}. Turn it on to use it.`);
    } catch (err) { status(err.message); }
  };
  wrap.addEventListener("change", async e => {
    if (e.target.dataset.pl !== "toggle") return;
    const id = e.target.closest("[data-plugin]").dataset.plugin;
    try { await setPluginEnabled(id, e.target.checked); changed = true; await draw(); }
    catch (err) { status(err.message); e.target.checked = !e.target.checked; }
  });
  wrap.addEventListener("click", async e => {
    const b = e.target.closest("[data-pl]");
    if (!b || b.dataset.pl === "toggle") return;
    const card = b.closest("[data-plugin]");
    if (b.dataset.pl === "pick-folder") wrap.querySelector("#plFolderInput").click();
    if (b.dataset.pl === "install-url") await install({ url: wrap.querySelector(".pl-url").value.trim() });
    if (b.dataset.pl === "reload") location.reload();
    if (b.dataset.pl === "remove" && card) {
      const p = data.plugins.find(x => x.id === card.dataset.plugin);
      if (!confirm(`Remove ${p ? p.name : "this plugin"}? Anything it added to your cases stays.`)) return;
      try { await removePlugin(card.dataset.plugin); changed = true; await draw(); status("Removed."); } catch (err) { status(err.message); }
    }
  });
  await draw();
  openDialog({ title: "Plugins", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
