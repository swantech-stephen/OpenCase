// Expenses by category and tax year (#1071): the lines in Payments (statements, invoices, receipts, CSV imports and
// lines typed in) sorted into categories and totaled for a year, with a CSV for whoever does the taxes. The category
// lists follow the IRS Schedule F (farm) and Schedule C (business) lines as a starting point; personal matters get
// household categories. Where a cost belongs on a return is for the person or their tax preparer to decide.
//
//   line.category: a category name from the matter's list, or "" (not sorted yet)
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Expenses = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const payments = () => (isNode ? require("./payments") : self.Payments);
  const str = v => (v == null ? "" : String(v));

  // [category, keywords that suggest it]
  const SETS = {
    farm: [
      ["Feed", ["feed", "hay", "grain", "silage", "mineral", "supplement"]],
      ["Seeds and plants", ["seed", "seedling", "plants", "transplant", "nursery"]],
      ["Fertilizers and lime", ["fertilizer", "lime", "manure", "compost", "nitrogen", "potash"]],
      ["Chemicals", ["pesticide", "herbicide", "fungicide", "insecticide", "spray", "chemical"]],
      ["Veterinary, breeding and medicine", ["vet", "veterinary", "vaccine", "breeding", "semen", "medicine", "animal health"]],
      ["Gasoline, fuel and oil", ["fuel", "diesel", "gas station", "gasoline", "propane", "shell", "exxon", "chevron", "oil change"]],
      ["Repairs and maintenance", ["repair", "parts", "maintenance", "tire", "service"]],
      ["Supplies", ["supplies", "supply", "tractor supply", "hardware", "lowes", "home depot", "fencing", "baling"]],
      ["Machine hire and custom work", ["custom", "hire", "harvesting", "combining", "spraying service"]],
      ["Labor hired", ["payroll", "labor", "wages", "contract labor"]],
      ["Rent or lease (land, animals)", ["land rent", "cash rent", "pasture rent", "lease payment"]],
      ["Rent or lease (vehicles, machinery, equipment)", ["equipment rental", "equipment lease", "rental"]],
      ["Insurance (other than health)", ["insurance", "crop insurance", "premium"]],
      ["Utilities", ["electric", "power", "water", "utility", "internet", "phone"]],
      ["Storage and warehousing", ["storage", "warehouse", "elevator", "grain bin"]],
      ["Freight and trucking", ["freight", "trucking", "hauling", "shipping"]],
      ["Taxes", ["property tax", "tax payment", "county tax"]],
      ["Interest", ["interest", "loan payment", "fsa loan", "farm credit"]],
      ["Conservation expenses", ["conservation", "terrace", "erosion"]],
      ["Other expenses", []]
    ],
    business: [
      ["Advertising", ["advertising", "ads", "facebook ads", "google ads", "marketing", "flyer"]],
      ["Car and truck expenses", ["fuel", "gas station", "gasoline", "diesel", "parking", "toll", "oil change"]],
      ["Commissions and fees", ["commission", "fee", "stripe", "square", "paypal fee"]],
      ["Contract labor", ["contractor", "freelance", "1099", "subcontract"]],
      ["Insurance (other than health)", ["insurance", "liability", "premium"]],
      ["Interest", ["interest", "loan payment"]],
      ["Legal and professional services", ["attorney", "lawyer", "legal", "accountant", "cpa", "bookkeeping"]],
      ["Office expense", ["office", "staples", "office depot", "printer", "ink", "postage", "usps"]],
      ["Rent or lease", ["rent", "lease"]],
      ["Repairs and maintenance", ["repair", "maintenance", "service call"]],
      ["Supplies", ["supplies", "supply", "materials", "inventory"]],
      ["Taxes and licenses", ["license", "permit", "tax", "registration"]],
      ["Travel", ["airline", "hotel", "lodging", "flight", "airbnb", "uber", "lyft"]],
      ["Meals", ["restaurant", "meal", "cafe", "coffee", "lunch", "dinner"]],
      ["Utilities", ["electric", "power", "water", "utility", "internet", "phone"]],
      ["Wages", ["payroll", "wages", "salary"]],
      ["Software and subscriptions", ["software", "subscription", "saas", "adobe", "microsoft", "google workspace"]],
      ["Other expenses", []]
    ],
    personal: [
      ["Housing", ["rent", "mortgage", "hoa", "landlord"]],
      ["Utilities", ["electric", "power", "water", "utility", "internet", "phone", "gas bill"]],
      ["Groceries", ["grocery", "groceries", "kroger", "publix", "walmart", "aldi", "food"]],
      ["Transportation", ["fuel", "gas station", "gasoline", "parking", "toll", "uber", "lyft", "car payment", "repair"]],
      ["Medical", ["pharmacy", "doctor", "hospital", "medical", "dental", "clinic", "cvs", "walgreens"]],
      ["Insurance", ["insurance", "premium"]],
      ["Childcare and education", ["daycare", "childcare", "tuition", "school"]],
      ["Debt payments", ["loan payment", "credit card payment", "interest"]],
      ["Legal and court costs", ["filing fee", "court", "attorney", "lawyer", "process server"]],
      ["Other", []]
    ]
  };
  const INCOME = "Income";

  /** The category names for a matter type (a lawsuit uses the personal list) */
  function categories(matterType) { return (SETS[matterType] || SETS.personal).map(c => c[0]); }

  /** A best guess from the description, or "" */
  function guess(line, matterType) {
    if (line && line.kind === "deposit") return INCOME;
    const text = ` ${str(line && line.description).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    let best = "", score = 0;
    for (const [name, words] of SETS[matterType] || SETS.personal) {
      for (const w of words) {
        if (text.includes(` ${w} `) || (w.length > 4 && text.includes(` ${w}`))) {
          if (w.length > score) { best = name; score = w.length; }
        }
      }
    }
    return best;
  }

  const lines = caseData => payments().state(caseData).lines;
  const isIncome = l => l.kind === "deposit" || l.category === INCOME;
  const counts = l => l.kind !== "invoice";   // an invoice is a bill, not money moved; its payment is the line that counts

  /** Sets one line's category ("" clears it). Returns the line or null. */
  function setCategory(caseData, id, category) {
    const l = lines(caseData).find(x => x.id === id);
    if (!l) return null;
    l.category = str(category).slice(0, 80);
    return l;
  }

  /** Fills in guesses for lines with no category; returns how many were set */
  function guessAll(caseData, matterType) {
    let n = 0;
    for (const l of lines(caseData)) {
      if (l.category) continue;
      const g = guess(l, matterType);
      if (g) { l.category = g; n++; }
    }
    return n;
  }

  /** Years that have lines, newest first */
  function years(caseData) {
    return [...new Set(lines(caseData).map(l => str(l.date).slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
  }

  /** { year, income, expenses, net, byCategory: [{ category, total, count }], unsorted: { total, count } } (cents) */
  function yearSummary(caseData, year) {
    const rows = lines(caseData).filter(l => str(l.date).startsWith(String(year)) && counts(l));
    const by = new Map();
    let income = 0, expenses = 0, unsorted = { total: 0, count: 0 };
    for (const l of rows) {
      if (isIncome(l)) { income += l.amount; continue; }
      expenses += l.amount;
      if (!l.category) { unsorted.total += l.amount; unsorted.count++; continue; }
      const c = by.get(l.category) || { category: l.category, total: 0, count: 0 };
      c.total += l.amount; c.count++;
      by.set(l.category, c);
    }
    const byCategory = [...by.values()].sort((a, b) => b.total - a.total);
    return { year: String(year), income, expenses, net: income - expenses, byCategory, unsorted };
  }

  const dollars = c => (c / 100).toFixed(2);
  const cell = v => { const s = str(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

  /** The year's lines as CSV (Date, Description, Category, Kind, Amount, Source), then the category totals */
  function csv(caseData, year) {
    const rows = lines(caseData).filter(l => str(l.date).startsWith(String(year)) && counts(l)).sort((a, b) => a.date.localeCompare(b.date));
    const out = [["Date", "Description", "Category", "Money in", "Money out", "Source"].join(",")];
    for (const l of rows) out.push([l.date, l.description, isIncome(l) ? INCOME : l.category || "Not sorted", isIncome(l) ? dollars(l.amount) : "", isIncome(l) ? "" : dollars(l.amount), l.cite || (l.source === "you" ? "Entered by hand" : l.source)].map(cell).join(","));
    const s = yearSummary(caseData, year);
    out.push("", ["Category", "Total"].join(","));
    s.byCategory.forEach(c => out.push([c.category, dollars(c.total)].map(cell).join(",")));
    if (s.unsorted.count) out.push(["Not sorted", dollars(s.unsorted.total)].map(cell).join(","));
    out.push(["Total money out", dollars(s.expenses)].join(","), ["Total money in", dollars(s.income)].join(","));
    return out.join("\n") + "\n";
  }

  return { SETS, INCOME, categories, guess, setCategory, guessAll, years, yearSummary, csv };
});
