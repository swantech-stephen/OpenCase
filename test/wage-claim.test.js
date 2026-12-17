// Unpaid wages and overtime (#781): overtime, the minimum wage, the time limit, import, and the letter
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../modules/wage-claim");

test("overtime is 1.5x the regular rate over 40 hours; the shortfall subtracts what was paid", () => {
  const c = {};
  W.set(c, { employer: "Acme", rate: "20" });
  W.addWeek(c, { weekOf: "2026-03-02", hours: 50, paid: "1000" });
  const [w] = W.weeks(c, { today: "2026-06-01" });
  assert.equal(w.overtimeHours, 10);
  assert.equal(w.owed, 40 * 2000 + 10 * 3000);
  assert.equal(w.short, 110000 - 100000);
  assert.equal(W.totals(c, { today: "2026-06-01" }).withLiquidated, 20000);
});

test("a rate below the minimum wage is figured at the minimum; the state minimum counts when higher", () => {
  const c = {};
  W.set(c, { rate: "5" });
  W.addWeek(c, { weekOf: "2026-03-02", hours: 40, paid: "200" });
  assert.equal(W.weeks(c, { today: "2026-04-01" })[0].regular, 725);
  W.set(c, { stateMinimum: "12.00" });
  const [w] = W.weeks(c, { today: "2026-04-01" });
  assert.equal(w.regular, 1200);
  assert.equal(w.short, 40 * 1200 - 20000);
  assert.match(W.warnings(c, { today: "2026-04-01" }).join(" "), /below the minimum wage of \$12\.00/);
});

test("weeks before the 2-year limit (3 if willful) are flagged and left out of the total", () => {
  const c = {};
  W.set(c, { rate: "10", filedOn: "2026-06-01" });
  W.addWeek(c, { weekOf: "2024-01-01", hours: 45, paid: "400" });
  W.addWeek(c, { weekOf: "2025-01-06", hours: 45, paid: "400" });
  let t = W.totals(c);
  assert.equal(t.outsideWeeks, 1);
  assert.equal(t.unpaid, 47500 - 40000);
  assert.match(W.warnings(c).join(" "), /outside the federal 2-year limit/);
  W.set(c, { willful: true });
  t = W.totals(c);
  assert.equal(t.outsideWeeks, 0);
  assert.equal(t.unpaid, 2 * 7500);
});

test("addWeek validates, replaces the same week, and importRows reads pasted rows", () => {
  const c = {};
  assert.match(W.addWeek(c, { weekOf: "x", hours: 1 }).error, /Which week/);
  assert.match(W.addWeek(c, { weekOf: "2026-01-05", hours: 200 }).error, /168/);
  assert.match(W.set(c, { rate: "abc" }).error, /hourly rate/);
  W.addWeek(c, { weekOf: "2026-01-05", hours: 40, paid: 0 });
  assert.equal(W.addWeek(c, { weekOf: "2026-01-05", hours: 42, paid: "$600" }).replaced, true);
  assert.equal(c.wageClaim.weeks.length, 1);
  const r = W.importRows(c, "Week,Hours,Paid\n2026-01-12, 48, 600\n2026-01-19\t44\t$612.50\t16\nbad line");
  assert.equal(r.added.length, 2);
  assert.equal(r.errors.length, 1);
  assert.equal(c.wageClaim.weeks.find(w => w.weekOf === "2026-01-19").rate, 1600);
});

test("the demand letter names the employer and total and escapes text", () => {
  const c = {};
  W.set(c, { employer: "Acme <Co>", rate: "15" });
  W.addWeek(c, { weekOf: "2026-03-02", hours: 45, paid: "600" });
  const html = W.demandHtml(c, { name: "Pat", today: "2026-04-01" });
  assert.match(html, /To: Acme &lt;Co&gt;/);
  assert.match(html, /owed \$112\.50 in unpaid wages, including overtime for 5 hours/);
  assert.match(html, /Pat/);
});
