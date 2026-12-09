const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/damages");

test("lines add up by category, proposed lines don't count, and interest is simple from each date", () => {
  const data = {};
  D.addLine(data, { category: "Repair and replacement", description: "Roof repair", amount: "$1,200.00", date: "2026-01-01", cite: "#[Exhibit 2, Pg 1]" });
  D.addLine(data, { category: "Medical expenses", description: "ER visit", amount: 84510, date: "2026-07-01" });
  D.addLine(data, { category: "Medical expenses", amount: "300", proposed: true });
  assert.equal(D.addLine(data, { amount: "none" }).error, "The amount is missing or zero.");
  assert.equal(data.damages.lines[0].cite, "Exhibit 2, Pg 1");
  let t = D.totals(data, "2027-01-01");
  assert.deepEqual(t.byCategory, [{ category: "Repair and replacement", amount: 120000 }, { category: "Medical expenses", amount: 84510 }]);
  assert.equal(t.principal, 204510);
  assert.equal(t.interest, 0);
  data.damages.interest = { rate: 7, from: "2026-03-01", to: "" };
  t = D.totals(data, "2027-03-01");
  // $1,200 from Mar 1 2026 (later than its own date) for 365 days at 7% = $84; $845.10 from Jul 1 for 243 days
  assert.equal(D.interestOn(data.damages.lines[0], data.damages.interest, "2027-03-01"), 8400);
  assert.equal(t.interest, 8400 + Math.round(84510 * 0.07 * 243 / 365));
  assert.equal(D.money(204510), "$2,045.10");
  assert.match(D.prayerText(data, "2027-03-01"), /^Special damages in the amount of \$2,045\.10, as itemized in the damages schedule, together with prejudgment interest$/);
  const html = D.scheduleHtml(data, { today: "2027-03-01" });
  assert.ok(html.includes("Subtotal: Medical expenses") && html.includes("Prejudgment interest at 7%") && !html.includes(">$3.00<"));
});

test("amounts in an exhibit's text become proposals with their page, largest first", () => {
  const found = D.findAmounts(["Invoice 77\nLabor $400.00\nParts $845.10\nTotal: $1,245.10", "Thank you. Paid 0.50"], "Exhibit 3");
  assert.deepEqual(found.map(f => [f.amount, f.cite]), [[124510, "Exhibit 3, Pg 1"], [84510, "Exhibit 3, Pg 1"], [40000, "Exhibit 3, Pg 1"]]);
  assert.match(found[0].description, /Total: \$1,245\.10/);
  assert.equal(D.parseAmount("USD 1,200"), 120000);
});
