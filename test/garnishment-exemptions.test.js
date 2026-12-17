const test = require("node:test");
const assert = require("node:assert");
const G = require("../modules/garnishment-exemptions");
const DeadlineRules = require("../modules/deadline-rules");

test("state is read-only and set/addSource store cents", () => {
  const c = {};
  assert.equal(G.state(c).kind, "bank");
  assert.equal(c.garnishment, undefined);
  G.set(c, { garnishee: "First Bank", held: "1,250.50", claimDue: "2026-12-20", servedOn: "bad" });
  assert.equal(c.garnishment.held, 125050);
  assert.equal(c.garnishment.servedOn, "");
  assert.ok(G.addSource(c, { kind: "nope" }).error);
  G.addSource(c, { kind: "socialSecurity", amount: "900", note: "deposited the 3rd" });
  G.addSource(c, { kind: "other", amount: 10000 });
  assert.equal(G.state(c).sources.length, 2);
  G.removeSource(c, 1);
  assert.deepEqual(G.state(c).sources.map(s => s.kind), ["socialSecurity"]);
});

test("federal wage limit: lesser of 25% or pay above 30x minimum wage", () => {
  assert.equal(G.wageLimit(100000).maxTaken, 25000);       // $1000 → 25%
  assert.equal(G.wageLimit(25000).maxTaken, 25000 - 21750); // $250 → above $217.50
  assert.equal(G.wageLimit(20000).maxTaken, 0);             // under the floor
});

test("warnings, claim and deadline", () => {
  const c = { caseInfo: { jurisdiction: "GA" } };
  assert.ok(G.warnings(c).some(w => /deadline/.test(w)));
  G.set(c, { kind: "bank", garnishee: "First Bank", held: 100000, claimDue: "2026-12-20" });
  G.addSource(c, { kind: "socialSecurity", amount: 90000 });
  const w = G.warnings(c, { law: "GA", today: "2026-12-10" });
  assert.ok(w.some(x => /31 C\.F\.R\. part 212/.test(x)));
  assert.ok(w.some(x => /less than the \$1,000\.00/.test(x)));
  assert.ok(w.some(x => /44-13-100/.test(x)));
  assert.ok(G.warnings(c, { today: "2026-12-21" }).some(x => /has passed/.test(x)));
  const html = G.claimHtml(c, { law: "GA", debtor: "Defendant" });
  assert.match(html, /First Bank/);
  assert.match(html, /\$900\.00 comes from social security or ssi/);
  assert.match(html, /42 U\.S\.C\. § 407/);
  const due = DeadlineRules.list(c, { now: "2026-12-01" }).find(d => d.id === "garnishment-claim");
  assert.ok(due, "deadline listed");
  assert.equal(due.due, "2026-12-20");
  G.set(c, { claimFiledOn: "2026-12-15" });
  assert.equal(G.deadlineEntries(c)[0].done, true);
  assert.deepEqual(G.deadlineEntries({}), []);
});

test("letter to the bank and the hearing on Deadlines (#853)", () => {
  const c = {};
  G.set(c, { kind: "bank", garnishee: "First Bank", servedOn: "2026-12-01", held: "1,500", hearingOn: "2027-01-10" });
  G.addSource(c, { kind: "veterans", amount: "1200", note: "deposited Dec 1" });
  G.addSource(c, { kind: "unemployment", amount: "300" });
  const html = G.bankLetterHtml(c, { name: "Pat Doe", today: "2026-12-05" });
  assert.match(html, /First Bank/);
  assert.match(html, /31 C\.F\.R\. part 212/);
  assert.match(html, /two months/);
  assert.match(html, /Veterans benefits: \$1,200\.00 \(deposited Dec 1\)/);
  assert.match(html, /Unemployment benefits: \$300\.00/);
  assert.match(html, /Pat Doe/);
  assert.match(G.bankLetterHtml({}), /\[List each source/);
  const e = G.deadlineEntries(c);
  assert.deepEqual(e.map(x => x.id), ["garnishment-hearing"]);
  G.set(c, { claimDue: "2026-12-20" });
  assert.deepEqual(G.deadlineEntries(c).map(x => x.id), ["garnishment-claim", "garnishment-hearing"]);
});

test("case kind: a garnished account is the debtor's side, not collecting a judgment", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "They garnished my bank account and froze my Social Security." } }).id, "garnishment");
  assert.equal(K.suggest({ caseInfo: { summary: "There was a bank levy on my checking account." } }).id, "garnishment");
  assert.equal(K.suggest({ caseInfo: { summary: "I won and want to garnish the judgment debtor's wages." } }).id, "judgment");
  assert.equal(K.suggest({ garnishment: { garnishee: "First Bank" } }).id, "garnishment");
});
