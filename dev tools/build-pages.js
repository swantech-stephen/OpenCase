// Builds the no-account demo as static files for GitHub Pages (.github/workflows/pages.yml).
// _site/index.html sends visitors to _site/demo/, which is the workspace with a fictional case; it runs with no
// server (STATIC_DEMO in modules/globals.js): nothing is saved or uploaded, and only a local model (LM Studio)
// can be used for AI. Run: node "dev tools/build-pages.js" [outDir]
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = path.resolve(process.argv[2] || path.join(root, "_site"));
const demo = path.join(out, "demo");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(demo, { recursive: true });

for (const dir of ["modules", "styles", "icons"]) fs.cpSync(path.join(root, dir), path.join(demo, dir), { recursive: true });
for (const file of ["main.js", "style.css", "manifest.webmanifest"]) fs.copyFileSync(path.join(root, file), path.join(demo, file));
// With OPENCASE_BUNDLE=1: one script and one stylesheet instead of about 2,100 files (modules/app-bundle.js)
const AppBundle = require(path.join(root, "modules", "app-bundle.js"));
const js = process.env.OPENCASE_BUNDLE === "1" && AppBundle.buildJs(root);
if (js) {
  fs.writeFileSync(path.join(demo, "main.js"), js.code);
  fs.writeFileSync(path.join(demo, "main.js.map"), js.map);
}
if (js) fs.writeFileSync(path.join(demo, "style.css"), AppBundle.buildCss(root).code);

let html = fs.readFileSync(path.join(root, "opencase.html"), "utf8");
// Root-relative links point at the server; on Pages the site lives under /<repo>/, so make them relative
html = html.replace(/(href|src)="\/(?!\/)/g, '$1="./');
const flag = '<script>window.OPENCASE_STATIC_DEMO = true;</script>';
if (!html.includes("<head>")) throw new Error("opencase.html has no <head>");
html = html.replace("<head>", `<head>\n  ${flag}`);
fs.writeFileSync(path.join(demo, "index.html"), html);

fs.writeFileSync(path.join(out, "index.html"), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>SuperSuit demo</title>
<meta http-equiv="refresh" content="0; url=demo/"><link rel="canonical" href="demo/"></head>
<body><p><a href="demo/">Open the SuperSuit demo</a></p></body></html>
`);
fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.log(`Built the static demo in ${out}`);
