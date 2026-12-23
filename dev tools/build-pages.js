// Builds the no-account demo as static files for GitHub Pages (.github/workflows/pages.yml).
// _site/index.html is the landing page; its buttons open _site/demo/, the workspace with a fictional case. It runs with no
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

// The landing page (index.html), without what needs a server: signing in and hosted accounts
const DemoCases = require(path.join(root, "modules", "demo-cases.js"));
let home = fs.readFileSync(path.join(root, "index.html"), "utf8");
home = home.replace(/[ \t]*<!-- server-only -->[\s\S]*?<!-- \/server-only -->\n?/g, "");
if (/login\.html/.test(home)) throw new Error("index.html links to the sign-in page outside a server-only block");
home = home.replace(/href="\/demo(\?[^"]*)?"/g, (all, query) => `href="demo/${query || ""}"`).replace(/href="\/"/g, 'href="./"').replace(/src="\/docs\/screenshots\//g, 'src="docs/screenshots/');
home = home.replace("<head>", `<head>\n  <script>window.DEMO_BASE = "demo/"; window.DEMO_CASE_LIST = ${JSON.stringify(DemoCases.list()).replace(/</g, "\\u003c")};</script>`);
// The icon, and the picture a shared link shows. A preview is fetched by another site, so the picture's address
// has to be complete: PAGES_URL is where this copy will live (the workflow passes it).
const site = (process.env.PAGES_URL || "https://swantech-stephen.github.io/SuperSuit/").replace(/\/*$/, "/");
home = home.replace(/href="\/icons\//g, 'href="demo/icons/');
home = home.replace('content="/docs/screenshots/social-card.png"', `content="${site}docs/screenshots/social-card.png"`);
home = home.replace('<meta property="og:type"', `<link rel="canonical" href="${site}">\n  <meta property="og:url" content="${site}">\n  <meta property="og:type"`);
if (/content="\/(?!\/)/.test(home)) throw new Error("index.html has a preview picture only the server answers");
const left = home.match(/(?:href|src)="\/(?!\/)[^"]*"/);
if (left) throw new Error(`index.html has a link only the server answers: ${left[0]}`);
fs.mkdirSync(path.join(out, "docs", "screenshots"), { recursive: true });
for (const [, shot] of home.matchAll(/src="docs\/screenshots\/([\w.-]+)"/g)) fs.copyFileSync(path.join(root, "docs", "screenshots", shot), path.join(out, "docs", "screenshots", shot));
fs.copyFileSync(path.join(root, "docs", "screenshots", "social-card.png"), path.join(out, "docs", "screenshots", "social-card.png"));
fs.writeFileSync(path.join(out, "index.html"), home);
fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.log(`Built the static demo in ${out}`);
