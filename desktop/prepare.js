// Copies the SuperSuit app (server, pages, modules, styles) into desktop/app, where main.js runs it and
// electron-builder packs it. Data is never copied: the desktop app keeps it in the user's app-data folder.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(__dirname, "app");
const FILES = ["server.js", "main.js", "style.css", "opencase.html", "index.html", "login.html", "admin.html",
  "phone-upload.html", "present.html", "channel.html", "testify-phone.html", "companion.html", "sw.js", "manifest.webmanifest", "package.json", "LICENSE"];
// docs: the guides, and the screenshots the landing page shows
const DIRS = ["modules", "styles", "icons", "plugins", "bench", "docs"];

function copy() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of FILES) {
    const from = path.join(ROOT, f);
    if (!fs.existsSync(from)) throw new Error(`Missing ${f}`);
    fs.copyFileSync(from, path.join(OUT, f));
  }
  for (const d of DIRS) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
  // The app's dependencies come from desktop/package.json, so they must cover the server's
  const want = Object.keys(require(path.join(ROOT, "package.json")).dependencies || {});
  const have = require("./package.json").dependencies || {};
  const missing = want.filter(d => !have[d]);
  if (missing.length) throw new Error(`desktop/package.json is missing dependencies: ${missing.join(", ")}`);
  console.log(`Copied the app into ${path.relative(ROOT, OUT)}`);
}

if (require.main === module) copy();
module.exports = { FILES, DIRS, copy };
