// For CI (#1357): says whether a pull request changes only documents and pictures, so the browser tests, which
// take about 25 minutes of runner time, can be skipped for it. The unit tests always run (they check the documents'
// links and pictures). Anything this doesn't recognize counts as code, so a mistake here runs too much, not too little.
// Run: node "dev tools/ci-docs-only.js" changed-files.txt   (prints docs_only=true or docs_only=false)
const fs = require("fs");

const DOCS = [
  /^[^/]+\.md$/,                          // README.md, CONTRIBUTING.md, AGENTS.md … at the top
  /^docs\//,                               // the guide, its pictures
  /^\.github\/ISSUE_TEMPLATE\//,
  /^\.github\/pull_request_template\.md$/,
  /^(dev tools|bench|plugins|desktop|mcp|claude-code-plugin)\/(.+\/)?README\.md$/,
  /^LICENSE$/
];
// A document the browser tests read: the landing page is built from index.html, and its pictures come from here
const TESTED = [/^docs\/screenshots\/(workspace|social-card)\.png$/];

/** True when every changed file is a document or a picture no browser test reads. No files, or too many to list, is false. */
function docsOnly(files) {
  const list = (files || []).map(f => String(f).trim()).filter(Boolean);
  if (!list.length || list.length >= 3000) return false;   // the API lists at most 3,000 files
  return list.every(file => DOCS.some(rule => rule.test(file)) && !TESTED.some(rule => rule.test(file)));
}

if (require.main === module) {
  const files = fs.readFileSync(process.argv[2], "utf8").split("\n");
  console.log(`docs_only=${docsOnly(files)}`);
}

module.exports = { docsOnly };
