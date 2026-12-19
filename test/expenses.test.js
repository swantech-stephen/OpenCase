const test = require("node:test");
const assert = require("node:assert");
const Payments = require("../modules/payments");
const Expenses = require("../modules/expenses");

const farm = () => {
  const c = {};
  Payments.add(c, [
    { date: "2026-03-02", description: "TRACTOR SUPPLY CO #123", amount: 8450, kind: "payment", cite: "Exhibit 1, Pg 1" },
    { date: "2026-03-09", description: "Co-op feed and hay", amount: 41000, kind: "payment", cite: "Exhibit 1, Pg 1" },
    { date: "2026-04-01", description: "Shell fuel diesel", amount: 12000, kind: "payment", cite: "Exhibit 1, Pg 2" },
    { date: "2026-04-15", description: "Cattle sale deposit", amount: 250000, kind: "deposit", cite: "Exhibit 1, Pg 2" },
    { date: "2026-05-01", description: "Invoice: Smith Vet", amount: 9900, kind: "invoice", cite: "Exhibit 2" },
    { date: "2026-05-03", description: "Something odd", amount: 500, kind: "payment", source: "you" },
    { date: "2025-12-30", description: "Feed", amount: 1000, kind: "payment" }
  ]);
  return c;
};

test("expenses: guesses a category from the words, by the matter's list", () => {
  assert.strictEqual(Expenses.guess({ description: "Co-op feed and hay" }, "farm"), "Feed");
  assert.strictEqual(Expenses.guess({ description: "TRACTOR SUPPLY CO" }, "farm"), "Supplies");
  assert.strictEqual(Expenses.guess({ description: "Shell fuel diesel" }, "farm"), "Gasoline, fuel and oil");
  assert.strictEqual(Expenses.guess({ description: "Adobe subscription" }, "business"), "Software and subscriptions");
  assert.strictEqual(Expenses.guess({ description: "Kroger #44" }, "personal"), "Groceries");
  assert.strictEqual(Expenses.guess({ description: "deposit", kind: "deposit" }, "farm"), "Income");
  assert.strictEqual(Expenses.guess({ description: "Something odd" }, "farm"), "");
  assert.deepStrictEqual(Expenses.categories("lawsuit"), Expenses.categories("personal"));
});

test("expenses: a year's totals by category, income apart, invoices not counted twice", () => {
  const c = farm();
  assert.strictEqual(Expenses.guessAll(c, "farm"), 6);
  assert.deepStrictEqual(Expenses.years(c), ["2026", "2025"]);
  const s = Expenses.yearSummary(c, 2026);
  assert.strictEqual(s.income, 250000);
  assert.strictEqual(s.expenses, 8450 + 41000 + 12000 + 500);
  assert.deepStrictEqual(s.byCategory.map(x => [x.category, x.total]), [["Feed", 41000], ["Gasoline, fuel and oil", 12000], ["Supplies", 8450]]);
  assert.deepStrictEqual(s.unsorted, { total: 500, count: 1 });
  const odd = c.payments.lines.find(l => l.description === "Something odd");
  Expenses.setCategory(c, odd.id, "Other expenses");
  assert.strictEqual(Expenses.yearSummary(c, 2026).unsorted.count, 0);
});

test("expenses: the CSV lists the year's lines and the totals", () => {
  const c = farm();
  Expenses.guessAll(c, "farm");
  const text = Expenses.csv(c, "2026");
  const rows = text.trim().split("\n");
  assert.strictEqual(rows[0], "Date,Description,Category,Money in,Money out,Source");
  assert.ok(rows.includes("2026-03-09,Co-op feed and hay,Feed,,410.00,\"Exhibit 1, Pg 1\""));
  assert.ok(rows.includes("2026-04-15,Cattle sale deposit,Income,2500.00,,\"Exhibit 1, Pg 2\""));
  assert.ok(rows.includes("2026-05-03,Something odd,Not sorted,,5.00,Entered by hand"));
  assert.ok(!text.includes("Smith Vet"), "the invoice is a bill, not money moved");
  assert.ok(!text.includes("2025-12-30"));
  assert.ok(rows.includes("Total money out,619.50"));
});
