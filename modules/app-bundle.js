// Server-only (like totp.js), and off unless OPENCASE_BUNDLE=1: joins the app's ES modules into one script and style.css's @imports into one
// stylesheet, so the browser loads two files instead of about 2,100. The source files stay as they are, one feature
// per file; this only changes how they are sent. Each module runs in its own function scope, in the same order the
// browser would run the import graph from main.js, and a source map points errors back at modules/<file>.js.
// It refuses (returns null, and the server sends the files one by one) when a module does something a plain join
// can't keep: exports, top-level await, or dynamic import().
"use strict";
const fs = require("fs");
const path = require("path");
const acorn = require("acorn");

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function vlq(n) {
  let v = n < 0 ? (-n << 1) | 1 : n << 1, s = "";
  do { let d = v & 31; v >>>= 5; if (v) d |= 32; s += B64[d]; } while (v);
  return s;
}

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (Array.isArray(v)) v.forEach(c => c && typeof c.type === "string" && walk(c, visit));
    else if (v && typeof v.type === "string") walk(v, visit);
  }
}

// Builds the JS bundle starting at <root>/<entry> (main.js). Returns { code, map, files } or null.
function buildJs(root, entry = "main.js") {
  const order = [], seen = new Set();
  const visit = rel => {
    if (seen.has(rel)) return true;
    seen.add(rel);
    const file = path.join(root, rel);
    const src = fs.readFileSync(file, "utf8");
    let ast;
    try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" }); }
    catch (err) { throw new Error(`${rel}: ${err.message}`); }
    const cuts = [], names = [];
    for (const node of ast.body) {
      if (node.type === "ImportDeclaration") {
        const dep = path.posix.normalize(path.posix.join(path.posix.dirname(rel), node.source.value));
        if (!node.source.value.startsWith(".")) return false;
        for (const sp of node.specifiers) {
          if (sp.type !== "ImportNamespaceSpecifier") return false;   // named imports would need exports
          names.push(sp.local.name);
        }
        if (!visit(dep)) return false;
        cuts.push([node.start, node.end, ""]);
      } else if (/^Export/.test(node.type)) return false;
    }
    let bad = false;
    walk(ast, n => {
      if (n.type === "ImportExpression") bad = true;
      if (n.type === "MetaProperty" && n.meta.name === "import") cuts.push([n.start, n.end, `({ url: new URL(${JSON.stringify("./" + rel)}, import.meta.url).href })`]);
    });
    // Top-level await: an await outside every function
    (function scan(node, inFn) {
      if (!node || typeof node.type !== "string" || bad) return;
      if (node.type === "AwaitExpression" && !inFn) bad = true;
      if (node.type === "ForOfStatement" && node.await && !inFn) bad = true;
      const fn = /Function/.test(node.type);
      for (const key of Object.keys(node)) {
        const v = node[key];
        if (Array.isArray(v)) v.forEach(c => scan(c, inFn || fn));
        else if (v && typeof v.type === "string") scan(v, inFn || fn);
      }
    })(ast, false);
    if (bad) return false;
    cuts.sort((a, b) => b[0] - a[0]);
    let code = src;
    for (const [s, e, w] of cuts) code = code.slice(0, s) + w + code.slice(e);
    // A removed import leaves its line break behind, so line numbers match the file
    const head = names.map(n => `const ${n} = Object.freeze({});`).join(" ");
    order.push({ rel, code, head });
    return true;
  };
  if (!visit(entry)) return null;

  // Join: each module in its own function; the map sends every line back to its file
  const out = [], sources = [], contents = [];
  let mappings = [], prevSrc = 0, prevLine = 0;
  const blank = () => mappings.push("");
  out.push("// SuperSuit app bundle: modules joined by modules/app-bundle.js (OPENCASE_BUNDLE=1)"); blank();
  order.forEach(({ rel, code, head }, i) => {
    sources.push(rel); contents.push(null);
    out.push(`// ${rel}`); blank();
    out.push(`(function () { ${head}`); blank();
    const lines = code.split("\n");
    lines.forEach((line, j) => {
      out.push(line);
      mappings.push("A" + vlq(i - prevSrc) + vlq(j - prevLine) + "A");
      prevSrc = i; prevLine = j;
    });
    out.push("})();"); blank();
  });
  out.push("//# sourceMappingURL=main.js.map");
  const map = { version: 3, file: "main.js", sources, names: [], mappings: mappings.join(";") };
  return { code: out.join("\n") + "\n", map: JSON.stringify(map), files: order.map(o => o.rel) };
}

// style.css with its @import lines replaced by the files' text. Only imports of local files at the top are joined.
function buildCss(root, entry = "style.css") {
  const src = fs.readFileSync(path.join(root, entry), "utf8");
  const files = [];
  const code = src.replace(/^@import\s+(?:url\(\s*)?(["'])([^"']+)\1\s*\)?\s*;[ \t]*$/gm, (all, q, href) => {
    if (/^[a-z]+:|^\/\//i.test(href)) return all;
    const rel = path.posix.normalize(href.replace(/^\.\//, ""));
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    if (/@import|url\(/i.test(text.replace(/\/\*[\s\S]*?\*\//g, ""))) throw new Error(`${rel} has an @import or url(); can't join it`);
    files.push(rel);
    return `/* ${rel} */\n${text.trim()}\n`;
  });
  return { code, files };
}

// Caches both bundles, rebuilding when a source file changes (checked at most every `checkMs`)
function createAppBundle(root, { checkMs = 1500, log = console } = {}) {
  let js = null, css = null, stamp = "", checkedAt = 0, failed = false;
  const fresh = () => {
    const now = Date.now();
    if (now - checkedAt < checkMs && (js || failed)) return;
    checkedAt = now;
    const files = (js ? js.files : []).concat(css ? css.files : [], ["main.js", "style.css", "modules/index.js"]);
    const next = files.map(f => { try { return fs.statSync(path.join(root, f)).mtimeMs; } catch { return 0; } }).join(",") + ":" + files.length;
    if (next === stamp && (js || failed)) return;
    try {
      const j = buildJs(root);
      const c = buildCss(root);
      js = j && { ...j, etag: `"js-${hash(j.code)}"` };
      css = { ...c, etag: `"css-${hash(c.code)}"` };
      failed = !j;
      if (!j) log.warn("[bundle] a module can't be joined (exports, top-level await or import()); sending modules one by one");
    } catch (err) {
      js = null; css = null; failed = true;
      log.warn(`[bundle] ${err.message}; sending files one by one`);
    }
    // Re-stat after the build so the file list matches what was joined
    const all = (js ? js.files : []).concat(css ? css.files : [], ["main.js", "style.css", "modules/index.js"]);
    stamp = all.map(f => { try { return fs.statSync(path.join(root, f)).mtimeMs; } catch { return 0; } }).join(",") + ":" + all.length;
  };
  return {
    js() { fresh(); return js; },
    css() { fresh(); return css; },
  };
}

function hash(s) {
  return require("crypto").createHash("sha1").update(s).digest("hex").slice(0, 16);
}

module.exports = { buildJs, buildCss, createAppBundle, vlq };
