const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/hoa-dispute");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, ledger and balance", () => {
  const c = {};
  assert.match(H.set(c, { state: "ZZ" }).error, /State/);
  assert.match(H.addNotice(c, { on: "2026-01-01", kind: "nope" }).error, /Kind/);
  assert.match(H.addEntry(c, { on: "2026-01-01", kind: "assessment" }).error, /amount/);
  assert.match(H.addSection(c, {}).error, /section/);
  H.addEntry(c, { on: "2026-01-01", kind: "assessment", amount: "450" });
  H.addEntry(c, { on: "2026-02-01", kind: "late-fee", amount: "25" });
  H.addEntry(c, { on: "2026-02-01", kind: "fine", amount: "100" });
  H.addEntry(c, { on: "2026-02-10", kind: "payment", amount: "450" });
  const t = H.totals(c);
  assert.deepEqual([t.charged, t.paid, t.balance, t.extras], [57500, 45000, 12500, 12500]);
  assert.equal(H.money(-500), "-$5.00");
});

test("warnings: lien, Florida fine without hearing, cure dates, sections, extras, records", () => {
  const c = {};
  H.set(c, { state: "FL", association: "Lakeview HOA", recordsRequestedOn: "2026-03-02" });
  H.addNotice(c, { on: "2026-03-01", kind: "fine", amount: "200", rule: "Rule 4.2 trash cans" });
  H.addNotice(c, { on: "2026-03-05", kind: "violation", cureBy: "2026-03-20" });
  H.addNotice(c, { on: "2026-03-06", kind: "lien" });
  H.addEntry(c, { on: "2026-03-01", kind: "late-fee", amount: "25" });
  H.addEntry(c, { on: "2026-03-02", kind: "payment", amount: "10" });
  const w = H.warnings(c, { today: "2026-03-18" }).join(" | ");
  assert.match(w, /lien or notice of lien is in the file/);
  assert.match(w, /fine has no hearing marked.*14 days/);
  assert.match(w, /respond by 2026-03-20 \(2 days\)/);
  assert.match(w, /sections of the declaration/);
  assert.match(w, /\$25\.00 of the charges/);
  assert.match(w, /ended 2026-03-16/);
  assert.match(w, /ch\. 720/);
  assert.deepEqual(H.recordsDue(c), { due: "2026-03-16", days: 10, rule: "Fla. Stat. § 720.303(5)" });
});

test("letters", () => {
  const c = {};
  H.set(c, { state: "GA", association: "Oak <Ridge> HOA", manager: "Prime Mgmt", account: "A-12", property: "12 Oak Ln" });
  const n = H.addNotice(c, { on: "2026-04-01", kind: "fine", amount: "150", rule: "Section 7.3 parking" }).notice;
  H.respond(c, n.id, { response: "The car was parked in my own driveway." });
  H.addSection(c, { doc: "Declaration", section: "7.3", says: "No parking on the street overnight" });
  const hr = H.hearingRequestHtml(c, n.id, { me: "Jane Roe", today: "2026-04-05" });
  assert.match(hr, /Oak &lt;Ridge&gt; HOA/);
  assert.match(hr, /for \$150\.00/);
  assert.match(hr, /my own driveway/);
  assert.match(hr, /Declaration § 7\.3: No parking/);
  assert.equal(H.hearingRequestHtml(c, "N9"), "");
  const rr = H.recordsRequestHtml(c, { me: "Jane Roe", today: "2026-04-05" });
  assert.match(rr, /O\.C\.G\.A\. § 14-3-1602/);
  assert.match(rr, /account ledger/);
});

test("deadlines", () => {
  const c = {};
  H.set(c, { state: "FL", recordsRequestedOn: "2099-03-02" });
  H.addNotice(c, { on: "2099-03-01", kind: "violation", cureBy: "2099-03-15" });
  const kinds = DeadlineRules.list(c, { now: new Date("2099-03-03T12:00:00Z") }).filter(e => /^hoa-/.test(e.kind));
  assert.deepEqual(kinds.map(e => [e.kind, e.due]).sort(), [["hoa-cure", "2099-03-15"], ["hoa-records", "2099-03-16"]]);
});

test("case kind: hoa", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "The HOA keeps fining me" } }).id, "hoa");
});
