const test = require("node:test");
const assert = require("node:assert");
const G = require("../modules/guardianship");
const DeadlineRules = require("../modules/deadline-rules");

test("record, options, steps, relatives and property", () => {
  const c = {};
  assert.ok(G.set(c, { hearingOn: "5/1/2026" }).error);
  assert.ok(G.set(c, { scope: "everything" }).error);
  G.set(c, { role: "petitioner", person: "Ann Lee", age: "adult", relationship: "daughter", scope: "full" });
  assert.ok(G.toggle(c, "tried", "magic").error);
  assert.ok(G.toggle(c, "other", "poa").error);
  G.toggle(c, "tried", "poa");
  G.toggle(c, "done", "petition");
  assert.deepStrictEqual(G.read(c).tried, { poa: true });
  assert.strictEqual(G.steps(c).find(s => s.id === "petition").done, true);
  assert.ok(G.addRelative(c, {}).error);
  const r = G.addRelative(c, { name: "Bob Lee", relation: "son" }).relative;
  assert.ok(G.noticed(c, r.id, "May 1").error);
  G.noticed(c, r.id, "2026-05-01");
  assert.strictEqual(G.read(c).relatives[0].noticedOn, "2026-05-01");
  G.addAsset(c, { what: "Checking", value: "$12,500" });
  const ss = G.addAsset(c, { what: "Social Security", income: "1,800" }).asset;
  assert.deepStrictEqual(G.totals(c), { value: 1250000, income: 180000 });
  assert.ok(G.remove(c, "assets", "nope").error);
  G.remove(c, "assets", ss.id);
  assert.strictEqual(G.read(c).assets.length, 1);
  // The person facing a petition doesn't file one, and a "person only" guardianship has no inventory step
  G.set(c, { role: "respondent" });
  assert.ok(!G.steps(c).some(s => s.id === "petition"));
  G.set(c, { role: "petitioner", scope: "person" });
  assert.ok(!G.steps(c).some(s => s.id === "inventory"));
});

test("state rules, dates and warnings", () => {
  const c = { caseInfo: { jurisdiction: "TX" }, guardianship: { role: "petitioner", scope: "full", appointedOn: "2026-02-28", hearingOn: "2026-02-10" } };
  assert.deepStrictEqual(G.dates(c), { hearingOn: "2026-02-10", inventoryDue: "2026-03-30", reportDue: "2027-02-28" });
  G.set(c, { inventoryDays: "45", lastReportOn: "2027-02-20" });
  assert.strictEqual(G.dates(c).inventoryDue, "2026-04-14");
  assert.strictEqual(G.dates(c).reportDue, "2028-02-20");
  const w = G.warnings(c, { today: "2026-05-01" }).join("\n");
  assert.match(w, /Tex\. Est\. Code/);
  assert.match(w, /inventory was due 2026-04-14/);
  assert.match(w, /Keep the person's money separate/);
  assert.match(w, /Information, not legal advice\./);
  const resp = G.warnings({ guardianship: { role: "respondent" } }).join("\n");
  assert.match(resp, /to a lawyer/);
  assert.match(resp, /least restrictive/);
  assert.match(G.warnings({ guardianship: { role: "petitioner", relatives: [{ name: "A" }, { name: "B" }] } }).join("\n"), /2 relatives haven't been sent notice/);
  assert.match(G.warnings({ guardianship: { role: "petitioner" } }).join("\n"), /Courts ask what less restrictive options/);
  assert.strictEqual(G.state({ caseInfo: { jurisdiction: "ZZ" } }), null);
  assert.strictEqual(G.inventoryDays({ caseInfo: { jurisdiction: "ZZ" } }), 90);
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "CA" }, guardianship: { role: "petitioner", person: "Ann <Lee>", relationship: "daughter", scope: "full", appointedOn: "2026-05-01", hearingOn: "2026-04-20", tried: { poa: true, supported: true } } };
  G.addRelative(c, { name: "Bob Lee", relation: "son", address: "1 Elm St" });
  G.addAsset(c, { what: "Checking", value: "12500", income: "0" });
  const pet = G.petitionHtml(c, { name: "Pat" });
  assert.match(pet, /Ann &lt;Lee&gt;/);
  assert.match(pet, /Financial power of attorney; Supported decision-making agreement/);
  assert.match(pet, /Bob Lee \(son\)/);
  assert.match(G.noticeHtml(c), /Bob Lee[\s\S]*1 Elm St/);
  assert.match(G.inventoryHtml(c, { name: "Pat" }), /due July 30, 2026[\s\S]*\$12,500\.00/);
  assert.match(G.reportHtml(c), /Accounting/);
  const ids = DeadlineRules.list(c, { now: "2026-04-01" }).map(d => d.id);
  assert.ok(["gdn-hearing", "gdn-inventory", "gdn-report"].every(i => ids.includes(i)));
  G.set(c, { inventoryOn: "2026-06-01" });
  assert.deepStrictEqual(G.deadlineEntries(c, { today: "2026-06-02" }).map(d => d.id), ["gdn-report"]);
});
