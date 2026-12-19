// The app bundle (modules/app-bundle.js): joins main.js's import graph into one script and style.css's @imports into
// one stylesheet, in the browser's order, and refuses what a plain join can't keep.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const B = require("../modules/app-bundle");

const tree = files => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-"));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
};
// Runs the bundle as a script with a fake window (import.meta stays out of these fixtures)
const run = code => { const window = { log: [] }; vm.runInNewContext(code.replace(/^\/\/# sourceMappingURL.*$/m, ""), { window }); return window; };

test("modules run in the browser's order, each in its own scope", () => {
  const dir = tree({
    "main.js": "import * as G from './modules/globals.js';\nimport './modules/index.js';\nwindow.log.push('main', typeof G);\n",
    "modules/globals.js": "import './a.js';\nvar shared = 'g';\nwindow.log.push('globals');\n",
    "modules/index.js": "import './a.js';\nimport './b.js';\n",
    "modules/a.js": "const shared = 'a'; window.log.push('a');\n",
    "modules/b.js": "let shared = 'b'; function f() {} window.log.push('b');\n",
  });
  const out = B.buildJs(dir);
  assert.deepStrictEqual(out.files, ["modules/a.js", "modules/globals.js", "modules/b.js", "modules/index.js", "main.js"]);
  assert.deepStrictEqual(run(out.code).log, ["a", "globals", "b", "main", "object"]);
});

test("line numbers survive, and the source map points back at each file", () => {
  const dir = tree({ "main.js": "import './modules/x.js';\n// two\nwindow.log.push(3);\n", "modules/x.js": "\n\nwindow.log.push('line 3');\n" });
  const out = B.buildJs(dir);
  const lines = out.code.split("\n"), map = JSON.parse(out.map);
  assert.deepStrictEqual(map.sources, ["modules/x.js", "main.js"]);
  const segs = map.mappings.split(";");
  assert.strictEqual(segs.length, lines.length - 2);       // every line but the sourceMappingURL comment (and the final newline) has an entry
  // Decode the mappings back to [generated line] -> [source, line]
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const decode = s => { const out = []; let v = 0, sh = 0; for (const ch of s) { const d = B64.indexOf(ch); v += (d & 31) << sh; if (d & 32) sh += 5; else { out.push(v & 1 ? -(v >> 1) : v >> 1); v = 0; sh = 0; } } return out; };
  let src = 0, line = 0; const where = {};
  segs.forEach((seg, i) => { if (!seg) return; const [, ds, dl] = decode(seg); src += ds; line += dl; where[i] = [map.sources[src], line + 1]; });
  const at = text => lines.findIndex(l => l.includes(text));
  assert.deepStrictEqual(where[at("'line 3'")], ["modules/x.js", 3]);
  assert.deepStrictEqual(where[at("push(3)")], ["main.js", 3]);
});

test("import.meta points at the module's own file", () => {
  const dir = tree({ "main.js": "import './modules/jobs.js';\n", "modules/jobs.js": "const W = new URL('./worker.js', import.meta.url);\n" });
  assert.match(B.buildJs(dir).code, /new URL\("\.\/modules\/jobs\.js", import\.meta\.url\)\.href/);
});

test("refuses what a join can't keep: exports, named imports, top-level await, import()", () => {
  for (const body of ["export const x = 1;", "await Promise.resolve();", "const m = () => import('./x.js');", "for await (const x of []) {}"]) {
    assert.strictEqual(B.buildJs(tree({ "main.js": "import './modules/m.js';\n", "modules/m.js": body + "\n" })), null, body);
  }
  assert.strictEqual(B.buildJs(tree({ "main.js": "import { x } from './modules/m.js';\n", "modules/m.js": "\n" })), null);
  // await inside a function is fine
  assert.ok(B.buildJs(tree({ "main.js": "import './modules/m.js';\n", "modules/m.js": "async function f() { await 1; }\n" })));
});

test("style.css's @imports are joined in order; a nested @import or url() is refused", () => {
  const dir = tree({ "style.css": '/* head */\n@import "./styles/a.css";\n@import url("./styles/b.css");\n@import url(\'https://x.test/f.css\');\n', "styles/a.css": ".a{}\n", "styles/b.css": ".b{}\n" });
  const out = B.buildCss(dir);
  assert.deepStrictEqual(out.files, ["styles/a.css", "styles/b.css"]);
  assert.ok(out.code.indexOf(".a{}") < out.code.indexOf(".b{}"));
  assert.match(out.code, /@import url\('https:\/\/x\.test\/f\.css'\);/);
  fs.writeFileSync(path.join(dir, "styles/b.css"), ".b{ background: url(x.png) }");
  assert.throws(() => B.buildCss(dir), /url\(/);
});

test("the cached bundle rebuilds when a file changes, and falls back to null when it can't join", async () => {
  const dir = tree({ "main.js": "import './modules/index.js';\n", "modules/index.js": "import './a.js';\n", "modules/a.js": "window.log.push(1);\n", "style.css": "" });
  const ab = B.createAppBundle(dir, { checkMs: 0, log: { warn() {} } });
  const first = ab.js();
  assert.ok(first.etag);
  await new Promise(r => setTimeout(r, 20));
  fs.writeFileSync(path.join(dir, "modules/a.js"), "window.log.push(2);\n");
  const t = new Date(Date.now() + 5000); fs.utimesSync(path.join(dir, "modules/a.js"), t, t);
  const second = ab.js();
  assert.notStrictEqual(second.etag, first.etag);
  assert.deepStrictEqual(run(second.code).log, [2]);
  fs.writeFileSync(path.join(dir, "modules/a.js"), "export const x = 1;\n");
  const t2 = new Date(Date.now() + 9000); fs.utimesSync(path.join(dir, "modules/a.js"), t2, t2);
  assert.strictEqual(ab.js(), null);
});

test("the real app joins", () => {
  const root = path.join(__dirname, "..");
  const out = B.buildJs(root);
  assert.ok(out, "a module in main.js's graph can't be joined");
  assert.ok(out.files.length > 1000);
  assert.strictEqual(out.files[out.files.length - 1], "main.js");
  assert.ok(out.files.indexOf("modules/globals.js") < out.files.indexOf("modules/esc.js"));
  assert.strictEqual(out.files[out.files.length - 2], "modules/index.js");
  const css = B.buildCss(root);
  assert.strictEqual(css.files.length, (fs.readFileSync(path.join(root, "style.css"), "utf8").match(/^@import/gm) || []).length);
});
