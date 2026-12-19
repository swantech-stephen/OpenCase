// The shared jurisdiction helpers (modules/law-id.js) that replaced a copy in each feature
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Jurisdictions = require("../modules/jurisdictions");

const load = (caseInfo, role = "Plaintiff") => {
  const ctx = { Jurisdictions, caseData: { caseInfo } };
  ctx.window = ctx;
  ctx.getDocumentContext = () => ({ jurisdiction: Jurisdictions.forInfo(caseInfo), activeRole: role });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "modules", "law-id.js"), "utf8"), ctx);
  return ctx;
};

test("lawId gives the saved jurisdiction's id, upper-cased, and US when none is set", () => {
  assert.strictEqual(load({ jurisdiction: "GA" }).lawId(), "GA");
  assert.strictEqual(load({ jurisdiction: "ga" }).lawId(), "GA");
  assert.strictEqual(load({ jurisdiction: "us" }).lawId(), "US");
  assert.strictEqual(load({}).lawId(), "US");
});

test("lawGaUs and docLawId follow the document context; lawPartyOpts adds the role", () => {
  assert.strictEqual(load({ jurisdiction: "ga" }).lawGaUs(), "GA");
  assert.strictEqual(load({ jurisdiction: "US" }).lawGaUs(), "US");
  assert.strictEqual(load({ jurisdiction: "US" }).docLawId(), "US");
  assert.deepStrictEqual({ ...load({ jurisdiction: "GA" }, "Defendant").lawPartyOpts() }, { law: "GA", party: "Defendant" });
  assert.deepStrictEqual({ ...load({ jurisdiction: "GA" }).lawPartyNameOpts() }, { law: "GA", party: "Plaintiff", name: "[Name]" });
});

test("no feature keeps its own copy of these helpers", () => {
  const dir = path.join(__dirname, "..", "modules");
  const copies = fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== "law-id.js").filter(f =>
    /^window\.\w+ = function \w+\(\) \{ (return String\(\(caseData\.caseInfo && caseData\.caseInfo\.jurisdiction\) \|\| "US"\);|const j = getDocumentContext\(\)\.jurisdiction; return \(j && j\.id\))/m.test(fs.readFileSync(path.join(dir, f), "utf8")));
  assert.deepStrictEqual(copies, [], "use lawId(), docLawId(), lawGaUs() or lawPartyOpts() from law-id.js");
  const inline = fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== "law-id.js").filter(f => {
    const s = fs.readFileSync(path.join(dir, f), "utf8");
    return s.includes('law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US")') || s.includes('Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"');
  });
  assert.deepStrictEqual(inline, [], "use lawPartyOpts(), lawPartyNameOpts() or lawGaUs() from law-id.js");
});

test("browser features take today's local date from DiscoveryResponse.todayIso()", () => {
  const dir = path.join(__dirname, "..", "modules");
  const agents = fs.readFileSync(path.join(__dirname, "..", "AGENTS.md"), "utf8");
  const shared = new Set((agents.split("also use:")[1].split("They contain")[0].match(/`[\w-]+\.js`/g) || []).map(s => s.slice(1, -1)));
  const copies = fs.readdirSync(dir).filter(f => f.endsWith(".js") && !shared.has(f)).filter(f => {
    const s = fs.readFileSync(path.join(dir, f), "utf8");
    return s.includes("getTimezoneOffset() * 60000).toISOString().slice(0, 10)") || /^window\.\w+Today = function/m.test(s);
  });
  assert.deepStrictEqual(copies, []);
});
