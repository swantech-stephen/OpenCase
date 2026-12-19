// Function Module: expenses by category and tax year (#1071), shown in Case -> Payments. Logic: expenses.js.
// The agent's tool (agent-tool-expenses.js) calls these same functions.

/** The category list this matter uses (a lawsuit uses the personal one) */
window.expenseMatter = function expenseMatter() {
  const t = MatterType.of(caseData);
  return t === "lawsuit" ? "personal" : t;
};

/** Fills in a category guess for every line without one; returns how many were set */
window.guessExpenseCategories = function guessExpenseCategories() {
  const n = Expenses.guessAll(caseData, expenseMatter());
  if (n) saveCaseState();
  return n;
};

window.setExpenseCategory = function setExpenseCategory(id, category) {
  const l = Expenses.setCategory(caseData, id, category);
  if (l) saveCaseState();
  return l;
};

/** A cash receipt or any line with no paper behind it: { date, description, amount (dollars), kind, category } */
window.addPaymentByHand = function addPaymentByHand({ date, description, amount, kind = "payment", category = "" } = {}) {
  const cents = Math.round(Number(String(amount).replace(/[$,\s]/g, "")) * 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return { error: "Give the date." };
  if (!String(description || "").trim()) return { error: "Say what it was." };
  if (!(cents > 0)) return { error: "Give the amount." };
  const added = Payments.add(caseData, [{ date, description: String(description).trim(), amount: cents, kind: kind === "deposit" ? "deposit" : "payment", source: "you" }]);
  if (!added.length) return { error: "That line is already there." };
  if (category) added[0].category = String(category);
  saveCaseState();
  return { added: added[0] };
};

window.downloadTaxYearCsv = function downloadTaxYearCsv(year) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([Expenses.csv(caseData, year)], { type: "text/csv" }));
  a.download = `money-${year}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
};
