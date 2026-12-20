// Reader bench (#1216): scoring, a run with a stand-in model, the recommendation and the kept choice.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const RB = require("../modules/reader-bench");

const M = n => require(`../modules/${n}`);
const mods = { PayStubs: M("pay-stubs"), RepairEstimates: M("repair-estimates"), UtilityBills: M("utility-bills"), LoanStatements: M("loan-statements"), NoticeReader: M("notice-reader"), LeaseTerms: M("lease-terms"), OrderReader: M("order-reader") };
const dir = path.join(__dirname, "..", "bench", "readers");
const papers = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort().flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));

test("score counts right, wrong and left out, and ignores extra fields", () => {
  const s = RB.score({ a: 1, b: "Hello  World", c: 3, d: 4 }, { a: 1, b: "hello world", c: 9, z: 7 });
  assert.deepStrictEqual([s.right, s.wrong, s.missing, s.fields], [2, 1, 1, 4]);
  assert.deepStrictEqual(s.wrongFields.map(w => w.field), ["c"]);
  assert.deepStrictEqual(s.missingFields, ["d"]);
});

test("every reader has sample papers, and the text reader reads them", async () => {
  const kinds = new Set(papers.map(p => p.kind));
  for (const r of RB.readers(mods)) assert.ok(kinds.has(r.kind), `papers for ${r.kind}`);
  const result = await RB.run({ papers, mods });
  assert.strictEqual(result.readers.length, 7);
  for (const r of result.readers) {
    assert.strictEqual(r.model, null);
    assert.strictEqual(r.recommend, "");
    assert.ok(r.text.right > 0, `${r.kind} reads something`);
    assert.strictEqual(r.text.right + r.text.wrong + r.text.missing, r.text.fields);
  }
});

test("a model that answers right is recommended where the text reader missed; a broken one isn't", async () => {
  const byStart = papers.map(p => [(p.text || p.pages[0]).slice(0, 60), p]);
  const good = async ({ messages }) => {
    const body = messages.map(m => m.content).join("\n");
    const hit = byStart.find(([s]) => body.includes(s));
    return { __bench: hit ? hit[1].expect : {} };
  };
  const result = await RB.run({ papers, mods, callModel: good });
  for (const r of result.readers) {
    assert.strictEqual(r.model.right, r.model.fields, `${r.kind}: all right with the model`);
    assert.strictEqual(r.recommend, r.text.right < r.text.fields ? "model" : "text", r.kind);
  }
  const broken = await RB.run({ papers, mods, callModel: async () => "not json" });
  for (const r of broken.readers) {
    assert.strictEqual(r.model.failed, r.papers.length);
    assert.strictEqual(r.recommend, "text");
    assert.match(r.why, /couldn't be read/);
  }
  assert.match(RB.report(result, { model: "stand-in" }), /Pay stubs \(2 papers, 17 fields\)/);
});

test("a model that gets fields wrong loses to the text reader", () => {
  const row = { papers: [{}], text: { right: 8, wrong: 0, missing: 0, fields: 8 }, model: { right: 9, wrong: 3, missing: 0, fields: 12, failed: 0 } };
  assert.strictEqual(RB.recommend({ ...row, text: { right: 8, wrong: 0, missing: 4, fields: 12 } }).recommend, "text");
  assert.strictEqual(RB.recommend({ ...row, text: { right: 8, wrong: 0, missing: 4, fields: 12 }, model: { right: 12, wrong: 0, missing: 0, fields: 12, failed: 0 } }).recommend, "model");
});

test("the kept choice decides whether a reader asks the model", () => {
  const choices = RB.choices({ readers: [{ kind: "paystub", recommend: "model" }, { kind: "lease", recommend: "text" }, { kind: "notice", recommend: "" }] });
  assert.deepStrictEqual(choices, { paystub: "model", lease: "text" });
  assert.strictEqual(RB.useModel("paystub", choices, true), true);
  assert.strictEqual(RB.useModel("lease", choices, true), false);
  assert.strictEqual(RB.useModel("notice", choices, true), true);
  assert.strictEqual(RB.useModel("paystub", choices, false), false);
});

test("every reader in the app takes its default from the kept choice", () => {
  for (const [f, k] of [["open-pay-stubs", "paystub"], ["open-repair-estimates", "estimate"], ["open-utility-bills", "utility"], ["open-loan-statements", "loanstatement"], ["open-notice-reader", "notice"], ["open-lease-terms", "lease"]]) {
    const src = fs.readFileSync(path.join(__dirname, "..", "modules", `${f}.js`), "utf8");
    assert.ok(src.includes(`readerUseModel("${k}")`), f);
  }
});
