// CI skips the browser tests for a change that only touches documents (#1357).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { docsOnly } = require("../dev tools/ci-docs-only");

test("a change to documents and pictures only is docs-only", () => {
  assert.equal(docsOnly(["README.md"]), true);
  assert.equal(docsOnly(["docs/GUIDE.md", "docs/screenshots/people.png", "CONTRIBUTING.md"]), true);
  assert.equal(docsOnly([".github/ISSUE_TEMPLATE/bug_report.yml", ".github/pull_request_template.md", "LICENSE"]), true);
  assert.equal(docsOnly(["dev tools/README.md", "desktop/README.md", "plugins/example-word-count/README.md"]), true);
  assert.equal(docsOnly(["README.md", "", "  "]), true, "blank lines in the list are ignored");
});

test("anything else, or one code file among documents, runs the browser tests", () => {
  for (const file of ["modules/case-chat.js", "index.html", "opencase.html", "style.css", "styles/people.css", "server.js", "package.json",
    "package-lock.json", "test/e2e/phone.spec.js", ".github/workflows/test.yml", "dev tools/build-pages.js", "modules/README.md.js", "docs.js", "icons/icon.svg"]) {
    assert.equal(docsOnly([file]), false, file);
    assert.equal(docsOnly(["README.md", file]), false, `README.md and ${file}`);
  }
  // Pictures the landing page and Pages tests load
  assert.equal(docsOnly(["docs/screenshots/workspace.png"]), false);
  assert.equal(docsOnly(["docs/screenshots/social-card.png"]), false);
});

test("an empty list, or one too long to be complete, is treated as code", () => {
  assert.equal(docsOnly([]), false);
  assert.equal(docsOnly(null), false);
  assert.equal(docsOnly(Array.from({ length: 3000 }, (_, i) => `docs/${i}.md`)), false);
});

test("the workflow asks before the browser tests, and every later step waits on the answer", () => {
  const yml = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "test.yml"), "utf8");
  const e2e = yml.slice(yml.indexOf("\n  e2e:"));
  assert.match(e2e, /id: scope/);
  assert.match(e2e, /ci-docs-only\.js/);
  // The slow steps are all skipped for a docs-only change; the job itself still runs and reports success
  for (const step of ["npm ci", "npx playwright install", "npm run test:e2e"]) {
    // "run: npm ci" on one line, or the command inside a "run: |" block
    const at = e2e.indexOf(step);
    assert.ok(at > 0, step);
    const before = e2e.slice(e2e.lastIndexOf("\n      - ", at), at);
    assert.match(before, /if: steps\.scope\.outputs\.docs_only != 'true'/, step);
  }
  assert.doesNotMatch(yml.slice(yml.indexOf("\n  unit:"), yml.indexOf("\n  e2e:")), /docs_only/, "the unit tests always run");
});
