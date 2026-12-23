// Reader bench (#1216): scoring, a run with a stand-in model, the recommendation and the kept choice.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const RB = require("../modules/reader-bench");

const M = n => require(`../modules/${n}`);
const mods = { PayStubs: M("pay-stubs"), RepairEstimates: M("repair-estimates"), UtilityBills: M("utility-bills"), LoanStatements: M("loan-statements"), NoticeReader: M("notice-reader"), LeaseTerms: M("lease-terms"), PaperSort: M("paper-sort"), Payments: M("payments"), OrderReader: M("order-reader") };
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
  assert.strictEqual(result.readers.length, 9);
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
    assert.strictEqual(r.recommend, r.rated ? "" : r.text.right < r.text.fields ? "model" : "text", r.kind);
  }
  const broken = await RB.run({ papers, mods, callModel: async () => "not json" });
  for (const r of broken.readers) {
    assert.strictEqual(r.model.failed, r.papers.length);
    assert.strictEqual(r.recommend, r.rated ? "" : "text");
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

test("bank and card statements: rows summed both ways, the messy paper needs the model", async () => {
  const P = M("payments");
  const r = RB.readers({ Payments: P })[0];
  const own = papers.filter(p => p.kind === "statement");
  // Each sample adds up: opening + in - out = closing on a bank account, opening + charges - payments on a card
  for (const p of own) {
    const e = p.expect, card = /minimum payment/i.test(p.text || p.pages.join("\n"));
    assert.strictEqual(card ? e.opening + e.moneyOut - e.moneyIn : e.opening + e.moneyIn - e.moneyOut, e.closing, p.id);
  }
  assert.deepStrictEqual(r.text(own[0]), own[0].expect, "a clean two-page statement reads whole with the text reader");
  assert.deepStrictEqual(r.text(own[1]), own[1].expect, "a card statement's payment counts as money in");
  assert.ok(RB.score(own[2].expect, r.text(own[2])).wrong > 0, "the messy one trips the text reader");
  const reply = { transactions: [
    { date: "Jun 3", description: "Mobile check deposit", amount: 275, direction: "in" },
    { date: "Jun 10", description: "Debit card - Hardware Barn", amount: 64.18, direction: "out" },
    { date: "Jun 21", description: "Zelle to R. Mendez", amount: 120, direction: "out" }] };
  assert.deepStrictEqual(r.model(reply, own[2]), own[2].expect, "a model's rows, dated without a year, are read");
});

test("ask again: a disagreement is asked about alone and scored against the right answer (#1244)", async () => {
  const all = { ...mods, AskAgain: M("ask-again"), ToCheck: M("to-check") };
  const paper = { kind: "paystub", id: "aa1", text: "ACME FARMS PAY STUB\nPay date 03/15/2026\nGross pay 1,265.00\nNet pay 980.00\nYTD 1,250.00", expect: { payDate: "2026-03-15", gross: 126500, net: 98000 } };
  // the model misreads gross (the YTD figure); asked again, it picks the line that says Gross pay
  const model = async ({ messages }) => {
    const user = messages[messages.length - 1].content;
    if (!/Which of these does the page say/.test(user)) return { __bench: { gross: 125000 } };
    return { answer: /A: \$1,265\.00/.test(user) ? "A" : "B" };
  };
  const r = (await RB.run({ papers: [paper], mods: all, callModel: model })).readers[0];
  assert.deepStrictEqual(r.askAgain, { asked: 1, settled: 1, wrong: 0, unsettled: 0 });
  const stubborn = async ({ messages }) => (/Which of these/.test(messages[messages.length - 1].content) ? { answer: /A: \$1,250\.00/.test(messages[1].content) ? "A" : "B" } : { __bench: { gross: 125000 } });
  const r2 = (await RB.run({ papers: [paper], mods: all, callModel: stubborn })).readers[0];
  assert.deepStrictEqual(r2.askAgain, { asked: 1, settled: 0, wrong: 0, unsettled: 1 });   // 1,250.00 isn't by "Gross pay": not kept
  const none = (await RB.run({ papers: [paper], mods, callModel: model })).readers[0];
  assert.strictEqual(none.askAgain, undefined);
});

test("naming papers (#1397): the samples hold together, and a model is rated on title, date, payee, amount and kind", async () => {
  const S = M("paper-sort"), mine = papers.filter(p => p.kind === "paper");
  assert.strictEqual(mine.length, 12);
  const one = { PaperSort: S };
  // A reply in the model's own shape, right on every field, goes through PaperSort.fromModel and scores full marks
  const replyFor = p => ({ title: p.sampleTitle, date: p.expect.date || "", payee: p.expect.payee || "", amount: p.expect.amount ? (p.expect.amount / 100).toFixed(2) : "", kind: p.expect.kind });
  const find = messages => mine.find(p => messages[1].content.startsWith(p.text.slice(0, 40)));
  let t = 0;
  const good = await RB.run({ papers: mine, mods: one, callModel: async ({ messages, response_format }) => { assert.strictEqual(response_format, S.NAME_SCHEMA); return replyFor(find(messages)); }, now: () => (t += 500) });
  const row = good.readers[0];
  assert.deepStrictEqual([row.kind, row.label, row.rated, row.recommend], ["paper", "Naming papers", true, ""]);
  assert.strictEqual(row.model.right, row.model.fields, JSON.stringify(row.papers.filter(p => p.model.wrong || p.model.missing).map(p => [p.id, p.model.wrongFields, p.model.missingFields])));
  assert.strictEqual(row.model.fields, 49);
  assert.strictEqual(row.text.right, 12);          // the first date on each page, and nothing else
  assert.match(row.why, /^The model got 49 of 49 right, about 0\.5 s a paper\. Only the model names papers/);
  assert.deepStrictEqual(RB.choices(good), {});     // nothing to keep: there is no text reader to fall back to
  assert.match(RB.report(good, { model: "m" }), /Naming papers \(12 papers, 49 fields\)\n  text reader: 12 right[^\n]*\n  with the model: 49 right[^\n]*\n  The model got 49 of 49 right/);

  // A model that makes up an amount, names the wrong payee and gives a vague title loses those fields
  const sloppy = await RB.run({ papers: mine.slice(0, 1), mods: one, callModel: async () => ({ title: "A document", date: "2026-09-21", payee: "Acme Feed", amount: "999.99", kind: "receipt" }) });
  const m = sloppy.readers[0].model;
  assert.deepStrictEqual([m.right, m.wrong, m.missing], [1, 2, 2]);   // date right; title and kind wrong; payee and amount dropped
  assert.match(sloppy.readers[0].why, /got 1 of 5 right, 2 wrong/);
  // Text reader only: rated rows say nothing
  assert.strictEqual((await RB.run({ papers: mine, mods: one })).readers[0].why, "Only the text reader was scored (no model).");
});
