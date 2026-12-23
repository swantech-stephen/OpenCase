// Which browser tests a pull request runs (dev tools/ci-affected-specs.js): the ones that have to do with the change,
// a few that walk the whole app, and everything whenever the change could reach anything
const test = require("node:test");
const assert = require("node:assert");
const { affected, namesOf } = require("../dev tools/ci-affected-specs.js");

// A small made-up repository
const FILES = {
  "modules/payments.js": '(function (root, factory) { root.Payments = factory(); })(this, function () { return {}; });',
  "modules/open-payments.js": 'window.openPayments = function openPayments() { Payments.list(); };',
  "modules/month-review.js": '(function (root, factory) { root.MonthReview = factory(); })(this, function () { return Payments.total(); });',
  "modules/open-month-review.js": 'window.openMonthReview = function openMonthReview() { MonthReview.build(); };',
  "modules/open-case-map.js": 'window.openCaseMap = function openCaseMap() {};',
  "modules/agent-tool-map.js": 'AgentTools.register({ name: "show_case_map", run: () => openCaseMap() });',
  "modules/globals.js": 'window.caseData = {};',
  "modules/tiny.js": 'window.go = function go() {};',
  "test/e2e/payments.spec.js": 'await page.evaluate(() => openPayments());',
  "test/e2e/month-review.spec.js": 'await page.evaluate(() => openMonthReview());',
  "test/e2e/case-map.spec.js": 'await page.evaluate(() => openCaseMap());',
  "test/e2e/agent-map.spec.js": 'tool("show_case_map")',
  "test/e2e/menu-windows.spec.js": 'every window',
  "test/e2e/other-1.spec.js": "", "test/e2e/other-2.spec.js": "", "test/e2e/other-3.spec.js": "", "test/e2e/other-4.spec.js": "", "test/e2e/other-5.spec.js": "",
  "test/e2e/other-6.spec.js": "", "test/e2e/other-7.spec.js": "", "test/e2e/other-8.spec.js": "", "test/e2e/other-9.spec.js": ""
};
const repo = {
  list: dir => Object.keys(FILES).filter(f => f.startsWith(`${dir}/`)).map(f => f.slice(dir.length + 1)),
  text: file => FILES[file]
};
const run = files => affected(files, repo);

test("a window's module runs its own tests and the ones that walk the whole app", () => {
  assert.deepStrictEqual(run(["modules/open-case-map.js"]), { all: false, specs: ["agent-map.spec.js", "case-map.spec.js", "menu-windows.spec.js"] });
});

test("a shared module also runs the tests of the windows that use it, one step out", () => {
  // Payments is used by its own window and by the month review, whose window is two steps away
  const out = run(["modules/payments.js"]);
  assert.strictEqual(out.all, false);
  assert.ok(out.specs.includes("payments.spec.js"));
  assert.ok(out.specs.includes("menu-windows.spec.js"));
  assert.ok(!out.specs.includes("case-map.spec.js"));
});

test("a changed test runs itself; unit tests, documents and maintainer scripts add nothing", () => {
  assert.deepStrictEqual(run(["test/e2e/other-3.spec.js", "test/payments.test.js", "README.md", "docs/GUIDE.md", "dev tools/readme-clips.js"]),
    { all: false, specs: ["menu-windows.spec.js", "other-3.spec.js"] });
});

test("anything that could reach every test runs them all", () => {
  for (const file of ["server.js", "opencase.html", "package.json", "style.css", ".github/workflows/test.yml", "modules/globals.js", "test/e2e/helpers.js", "styles/variables.css", "modules/removed-thing.js", "modules/tiny.js"]) {
    assert.strictEqual(run([file]).all, true, file);
  }
  assert.strictEqual(run([]).all, true);
  assert.ok(run(["server.js"]).why.includes("server.js"));
});

test("a feature's stylesheet goes with its module", () => {
  FILES["styles/case-map.css"] = "";
  const out = run(["styles/case-map.css"]);
  assert.strictEqual(out.all, false);
  assert.ok(out.specs.includes("case-map.spec.js"));
});

test("when most of the suite has to do with the change, the whole suite runs", () => {
  const many = { ...repo, text: file => (file.startsWith("test/e2e/") ? "openPayments()" : FILES[file]) };
  const out = affected(["modules/open-payments.js"], many);
  assert.strictEqual(out.all, true);
  assert.match(out.why, /of 14 tests/);
});

test("names: window functions, the namespace and registered tools; short names are left out", () => {
  assert.deepStrictEqual(namesOf('window.openThing = function () {}; root.Thing = factory(); window.go = 1; name: "find_things"').sort(), ["Thing", "find_things", "openThing"]);
});
