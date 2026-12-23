// Release notes from the changelog (#1358). The desktop workflow runs this when a v* tag is pushed and puts the
// result in the draft release, and electron-builder puts it in the update the app offers.
// Run: node "dev tools/release-notes.js" 1.2.0 [--unsigned]   (prints the notes; exits 1 if the version has no entry)
const fs = require("fs");
const path = require("path");

/** The changelog's entry for a version ("1.2.0" or "v1.2.0"), without its heading; "" when there is none */
function entryFor(changelog, version) {
  const wanted = String(version || "").replace(/^v/, "").trim();
  if (!wanted) return "";
  const lines = String(changelog || "").split(/\r?\n/);
  const start = lines.findIndex(line => /^## /.test(line) && line.slice(3).trim().replace(/^v/, "").split(/[\s(]/)[0] === wanted);
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^## /.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

const UNSIGNED = "**Opening the installer.** These installers are not signed with a publisher's certificate, so Windows (SmartScreen: More info, then Run anyway) and macOS (right-click the app, then Open) warn the first time. `docs/DESKTOP.md` has the steps.";

/** The notes for a release: the version's entry, and for unsigned builds how to get past the first-open warning */
function notes(changelog, version, { unsigned = false } = {}) {
  const entry = entryFor(changelog, version);
  if (!entry) return "";
  return unsigned ? `${entry}\n\n${UNSIGNED}` : entry;
}

if (require.main === module) {
  const version = process.argv[2];
  const text = notes(fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8"), version, { unsigned: process.argv.includes("--unsigned") });
  if (!text) { console.error(`CHANGELOG.md has no entry for ${version || "(no version given)"}. Add a "## ${String(version || "x.y.z").replace(/^v/, "")}" section before tagging.`); process.exit(1); }
  console.log(text);
}

module.exports = { entryFor, notes };
