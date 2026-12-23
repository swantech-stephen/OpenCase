// For CI: which browser tests a pull request needs. The whole suite is about 500 files and takes four runners
// around half an hour, and most changes touch one feature, so a pull request runs the tests that have something to
// do with what it changed, plus a few that walk the whole app. A push to main still runs everything, which is the
// backstop for what this misses. Anything this doesn't understand runs everything, so a mistake here runs too much,
// not too little.
// Run: node "dev tools/ci-affected-specs.js" changed-files.txt   (prints "all", or one spec file per line)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
// Tests that open every window, call every tool or load the published demo: run on every pull request
const ALWAYS = ["menu-windows.spec.js", "ask-reads.spec.js", "language-coverage.spec.js", "pages-demo.spec.js", "app-bundle.spec.js"];
// Modules everything stands on: a change to one runs the whole suite
const CORE = new Set(["globals.js", "index.js", "init.js", "render-all.js", "normalize-case-data.js", "create-empty-case.js", "case-documents.js",
  "open-dialog.js", "i18n.js", "agent-tool-registry.js", "agent-tool-router.js", "run-agent-action.js", "case-chat.js", "demo-cases.js", "demo-lived-in.js"]);
// More than this share of the suite, and picking tests saves too little to be worth what it might miss
const MOST = 0.4;

/** The names a module gives the rest of the app: window functions, its namespace, the agent tools it registers */
function namesOf(text) {
  const names = new Set();
  for (const [, n] of text.matchAll(/\bwindow\.([A-Za-z_$][\w$]*)\s*=/g)) names.add(n);
  for (const [, n] of text.matchAll(/\broot\.([A-Za-z_$][\w$]*)\s*=\s*factory/g)) names.add(n);
  for (const [, n] of text.matchAll(/\bname:\s*"([a-z][a-z0-9_]{3,})"/g)) names.add(n);
  // short or everyday names would match half the suite by accident
  return [...names].filter(n => n.length >= 5);
}
const mentions = (text, names) => names.some(n => new RegExp(`(^|[^\\w$])${n.replace(/[$]/g, "\\$")}([^\\w$]|$)`).test(text));

/**
 * files: the paths a pull request changed. read(dir) lists a folder, text(file) reads a file (both relative to the
 * repository), so the tests can stand in a small made-up repository.
 * Returns { all: true, why } or { all: false, specs: [...] }.
 */
function affected(files, { list = dir => fs.readdirSync(path.join(ROOT, dir)), text = file => fs.readFileSync(path.join(ROOT, file), "utf8") } = {}) {
  const changed = (files || []).map(f => String(f).trim()).filter(Boolean);
  if (!changed.length || changed.length >= 3000) return { all: true, why: "no list of changed files" };
  const specs = list("test/e2e").filter(f => f.endsWith(".spec.js"));
  const modules = list("modules").filter(f => f.endsWith(".js"));
  const picked = new Set(ALWAYS.filter(s => specs.includes(s)));
  const touched = new Set();   // module files whose behaviour may have changed

  for (const file of changed) {
    let m;
    if ((m = file.match(/^test\/e2e\/([^/]+\.spec\.js)$/))) { if (specs.includes(m[1])) picked.add(m[1]); continue; }
    if (/^test\/e2e\//.test(file)) return { all: true, why: `${file} is shared by the browser tests` };
    if (/^test\//.test(file)) continue;                                   // unit tests and their fixtures
    if (/^(docs\/|[^/]+\.md$|LICENSE$|\.github\/ISSUE_TEMPLATE\/|\.github\/pull_request_template\.md$)/.test(file) && !/^docs\/screenshots\/(workspace|social-card)\.png$/.test(file)) continue;
    if (/^(dev tools|bench)\//.test(file)) continue;                      // maintainer scripts; their tests are unit tests
    if ((m = file.match(/^modules\/([^/]+\.js)$/))) {
      if (CORE.has(m[1])) return { all: true, why: `${file} is a module everything stands on` };
      touched.add(m[1]);
      continue;
    }
    if ((m = file.match(/^styles\/([^/]+)\.css$/))) {
      // a feature's stylesheet goes with the module of the same name, or its window (open-<name>.js)
      const mine = [`${m[1]}.js`, `open-${m[1]}.js`, `render-${m[1]}.js`].filter(f => modules.includes(f));
      if (!mine.length) return { all: true, why: `${file} isn't one feature's stylesheet` };
      mine.forEach(f => touched.add(f));
      continue;
    }
    return { all: true, why: `${file} can affect any test` };              // server.js, the pages, package.json, workflows …
  }

  // A module that was deleted has no names to look for: what used it is unknown
  const names = [];
  for (const f of touched) {
    if (!modules.includes(f)) return { all: true, why: `modules/${f} was removed` };
    names.push(...namesOf(text(`modules/${f}`)));
  }
  if (touched.size && !names.length) return { all: true, why: "the changed modules name nothing a test could mention" };
  // One step out: the modules that call what changed (a window that shows a changed module's numbers)
  const callers = [];
  if (names.length) {
    for (const f of modules) {
      if (touched.has(f)) continue;
      const body = text(`modules/${f}`);
      if (mentions(body, names)) callers.push(...namesOf(body));
    }
  }
  const look = [...new Set([...names, ...callers])];
  if (look.length) for (const s of specs) if (!picked.has(s) && mentions(text(`test/e2e/${s}`), look)) picked.add(s);
  if (picked.size > specs.length * MOST) return { all: true, why: `${picked.size} of ${specs.length} tests have to do with the change` };
  return { all: false, specs: [...picked].sort() };
}

if (require.main === module) {
  const out = affected(fs.readFileSync(process.argv[2], "utf8").split("\n"));
  if (out.all) { console.error(`Running every browser test: ${out.why}.`); console.log("all"); }
  else { console.error(`Running ${out.specs.length} browser tests that have to do with the change.`); console.log(out.specs.map(s => `test/e2e/${s}`).join("\n")); }
}

module.exports = { affected, namesOf };
