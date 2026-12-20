// What kind of paper a document looks like (#1199), so the right reader can be offered: pay stubs, bank statements,
// text screenshots, medical bills and EOBs, leases, insurance declarations. Each kind has a few strong words and
// patterns; a document is that kind when enough of them are on its pages. Local and quick; it only suggests, and
// never reads anything. A new reader adds one entry to KINDS.
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocKinds = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v));

  // [pattern, weight, the words shown as the reason]. A kind needs `min` in weight from at least two patterns.
  const KINDS = [
    { kind: "paystub", label: "a pay stub", area: "Hours and pay", open: "openPayStubs", read: "readPayStub", tool: "pay_stubs", min: 5,
      signs: [[/\bgross\s+(pay|earnings|wages)\b/i, 2, "gross pay"], [/\bnet\s+pay\b/i, 2, "net pay"], [/\b(ytd|year[\s-]to[\s-]date)\b/i, 1, "year to date"],
        [/\bpay\s+(period|date)\b|\bperiod\s+(ending|beginning)\b/i, 2, "pay period"], [/\b(fica|medicare|social\s+security|federal\s+(income\s+)?(tax|withholding)|fed\s+w\/?h)\b/i, 1, "withholding"],
        [/\b(regular|overtime|o\/t)\s+(hours|pay|earnings)\b|\bhours\s+rate\b/i, 1, "hours and rate"], [/\bearnings\s+statement\b|\bpay\s*stub\b|\bdirect\s+deposit\s+advice\b/i, 2, "earnings statement"]] },
    { kind: "bank", label: "a bank or card statement", area: "Payments", open: "openPayments", tool: "find_payments", min: 5,
      signs: [[/\b(beginning|opening|previous)\s+balance\b/i, 2, "beginning balance"], [/\b(ending|closing|new)\s+balance\b/i, 2, "ending balance"],
        [/\bstatement\s+(period|date|closing date)\b/i, 2, "statement period"], [/\bdeposits?\s+(and|&)\s+(other\s+)?(credits|additions)\b|\bwithdrawals?\s+(and|&)\s+(other\s+)?(debits|subtractions)\b/i, 2, "deposits and withdrawals"],
        [/\bchecks?\s+(paid|cleared)\b|\bdebit\s+card\s+purchase\b|\bpayment\s+due\s+date\b|\bminimum\s+payment\b/i, 1, "checks or card activity"], [/\b(account|acct)\s*(number|no\.?|#)\b/i, 1, "account number"]] },
    { kind: "eob", label: "a medical bill or EOB", area: "Medical bills", open: "openMedicalBills", tool: "read_medical_bills", min: 5,
      signs: [[/\bexplanation\s+of\s+benefits\b|\bthis\s+is\s+not\s+a\s+bill\b/i, 3, "explanation of benefits"], [/\b(dates?\s+of\s+service|service\s+dates?)\b/i, 2, "date of service"],
        [/\b(patient|member)\s+(responsibility|balance|owes)\b|\bamount\s+(you|patient)\s+(may\s+)?owes?\b/i, 2, "patient responsibility"], [/\b(allowed|billed|charged)\s+amount\b|\bamount\s+(billed|allowed)\b/i, 1, "billed and allowed"],
        [/\bcpt\b|\bprocedure\s+code\b|\bicd-?10\b/i, 1, "procedure codes"], [/\b(guarantor|statement\s+date).{0,40}\b(patient|account)\b|\bplease\s+pay\s+this\s+amount\b/i, 1, "patient statement"]] },
    { kind: "lease", label: "a lease", area: "My lease", open: "openLeaseTerms", read: "readLeaseTerms", tool: "lease_terms", min: 5, need: /\blease\b|\brental\s+agreement\b/i,
      signs: [[/\b(residential\s+)?lease(\s+agreement)?\b|\brental\s+agreement\b/i, 2, "lease"], [/\blandlord\b/i, 1, "landlord"], [/\btenants?\b|\blessee\b/i, 1, "tenant"],
        [/\bsecurity\s+deposit\b/i, 2, "security deposit"], [/\b(monthly\s+)?rent\s+(of|is|shall\s+be|in\s+the\s+amount)\b|\brent\s+is\s+due\b/i, 2, "rent"], [/\bterm\s+of\s+(this\s+)?(lease|agreement)\b|\bcommenc\w+\s+on\b/i, 1, "the term"]] },
    { kind: "insurance", label: "an insurance declarations page", area: "Insurance policies", open: "openInsurancePolicies", tool: "insurance_policies", min: 5, need: /\bdeclarations?\b/i,
      signs: [[/\bdeclarations?(\s+page)?\b/i, 2, "declarations"], [/\bpolicy\s+(number|no\.?|period)\b/i, 2, "policy number"], [/\bnamed\s+insured\b/i, 2, "named insured"],
        [/\bcoverage\s+[a-f]\b|\b(bodily\s+injury|property\s+damage)\s+liability\b|\bcollision\b|\bcomprehensive\b/i, 1, "coverages"], [/\b(annual|total|policy)\s+premium\b/i, 1, "premium"], [/\bdeductible\b/i, 1, "deductible"]] },
    { kind: "taxform", label: "a tax form (W-2, 1099, 1098)", area: "Tax forms", open: "openTaxForms", read: "readTaxForm", tool: "tax_forms", min: 5,
      signs: [[/\bform\s+(w-?2|1099-?[a-z]{1,4}|1098(-[et])?)\b|\b(w-?2|1099-(nec|misc|int|div|g|k|r))\b/i, 2, "form number"], [/\bwage\s+and\s+tax\s+statement\b|\bnonemployee\s+compensation\b|\binterest\s+income\b|\bmortgage\s+interest\s+statement\b/i, 2, "form name"],
        [/\bomb\s+no\.?\s*1545\b|\binternal\s+revenue\s+service\b|\bdepartment\s+of\s+the\s+treasury\b/i, 2, "IRS"], [/\b(employer|payer|recipient|employee)['’]?s\s+(tin|identification\s+number|name|ssn)\b|\b(ein|tin)\b/i, 1, "payer and recipient"],
        [/\bfederal\s+income\s+tax\s+withheld\b|\bwages,\s+tips\b/i, 1, "withholding"]] },
    { kind: "creditreport", label: "a credit report", area: "Credit report errors", open: "openCreditDispute", read: "readCreditReport", tool: "credit_dispute", min: 5, need: /\b(equifax|experian|transunion)\b/i,
      signs: [[/\bcredit\s+(report|file)\b|\bconsumer\s+disclosure\b/i, 2, "credit report"], [/\b(equifax|experian|transunion)\b/i, 2, "the bureau"], [/\binquir(y|ies)\b/i, 1, "inquiries"],
        [/\bpayment\s+(history|status)\b|\bpay\s+status\b|\b(30|60|90)\s+days\s+late\b/i, 1, "payment history"], [/\bdate\s+opened\b|\bhigh\s+(balance|credit)\b|\bcredit\s+limit\b/i, 1, "account details"]] },
    { kind: "propertytax", label: "a property tax notice", area: "Property tax", open: "openPropertyTax", read: "readPropertyTaxNotice", tool: "property_tax", min: 5,
      signs: [[/\b(assessment|valuation)\s+notice\b|\bnotice\s+of\s+(assessment|value)\b|\bproperty\s+tax\s+(notice|bill|statement)\b/i, 2, "assessment notice"], [/\b(assessed|appraised|fair\s+market|taxable)\s+value\b/i, 2, "assessed value"],
        [/\b(parcel|map|account)\s*(id|number|no\.?|#)\b|\bparcel\b/i, 1, "parcel"], [/\b(appeal|protest)\b.{0,60}\b(deadline|days|by|before)\b/i, 2, "appeal deadline"], [/\b(tax\s+)?(assessor|board\s+of\s+(tax\s+)?assessors|appraisal\s+district)\b/i, 1, "assessor"]] },
    { kind: "estimate", label: "a repair estimate", area: "Repair estimates", open: "openRepairEstimates", read: "readRepairEstimate", tool: "repair_estimates", min: 5, need: /\b(estimate|quote|proposal|repair\s+order)\b/i,
      signs: [[/\b(repair\s+)?estimate(\s+of\s+record|\s+date)?\b|\bproposal\b|\bquote\b/i, 2, "estimate"], [/\b(sub\s*-?total|grand\s+total|estimate\s+total)\b/i, 2, "totals"],
        [/\blabou?r\b/i, 1, "labor"], [/\bparts?\b|\bmaterials?\b/i, 1, "parts or materials"], [/\d+(\.\d+)?\s*(hrs?|hours?)\s*(@|at|x)/i, 2, "hours at a rate"], [/\b(repl|r&i|rpr|refinish|tear\s+off)\b/i, 1, "repair lines"]] },
    { kind: "order", label: "a court order", area: "Court orders", open: "openOrderReader", read: "readCourtOrder", tool: "read_order", min: 5, need: /\bORDER(?:ED)?\b/,
      signs: [[/\bIT\s+IS\s+(?:HEREBY\s+|FURTHER\s+)?ORDERED\b|\bSO\s+ORDERED\b|\bORDERED,?\s+ADJUDGED\b/, 3, "ordered"], [/\b(GRANTED|DENIED)\b/, 2, "granted or denied"],
        [/\b(?:district|superior|circuit|county|probate|family)\s+court\b|\bcourt\s+of\b/i, 1, "a court"], [/\b(judge|justice|magistrate)\b/i, 1, "a judge"], [/\bshall\b.{0,120}\bwithin\s+\w+\s*(?:\(\d+\)\s*)?days\b/i, 2, "a time limit"]] },
    { kind: "notice", label: "a notice or decision letter", area: "Notices and decision letters", open: "openNoticeReader", read: "readNoticeLetter", tool: "notices", min: 5,
      signs: [[/\b(notice\s+of\s+(?:decision|determination|violation|action|intent)|decision\s+letter|determination)\b/i, 2, "notice or decision"], [/\b(appeal|request\s+a\s+(?:fair\s+)?hearing|reconsideration)\b/i, 2, "how to appeal"],
        [/\bwithin\s+\d+\s+(?:calendar\s+|business\s+)?days\b|\bno\s+later\s+than\b|\bmust\s+be\s+received\s+by\b/i, 2, "a deadline"], [/\b(denied|terminated|reduced|suspended|ineligible|in\s+violation)\b/i, 1, "a decision"], [/\b(department|agency|administration|division|district|association)\b/i, 1, "an agency or association"]] },
    { kind: "loanstatement", label: "a loan or mortgage statement", area: "Loan statements", open: "openLoanStatements", read: "readLoanStatement", tool: "loan_statements", min: 5, need: /\bprincipal\b/i,
      signs: [[/\b(mortgage|loan)\s+statement\b/i, 2, "statement"], [/\b(principal\s+balance|unpaid\s+principal|outstanding\s+principal)\b/i, 2, "principal balance"], [/\bescrow\b/i, 1, "escrow"],
        [/\b(applied\s+to\s+(?:principal|interest|escrow)|past\s+payments\s+breakdown)\b/i, 2, "how the payment was applied"], [/\b(payment\s+due\s+date|amount\s+due)\b/i, 1, "amount due"]] },
    { kind: "utility", label: "a utility, phone or internet bill", area: "Utility bills", open: "openUtilityBills", read: "readUtilityBill", tool: "utility_bills", min: 5, need: /\b(amount\s+due|total\s+due)\b/i,
      signs: [[/\b(kwh|therms?|ccf|hcf|gallons)\b/i, 2, "usage units"], [/\b(meter|reading)\b/i, 2, "meter reading"], [/\b(service\s+period|billing\s+period|service\s+from)\b/i, 2, "service period"],
        [/\b(electric|water|sewer|natural\s+gas|internet|wireless)\b/i, 1, "a utility"], [/\b(disconnect(?:ed|ion)?|shut\s*off)\b/i, 1, "disconnection"]] },
    { kind: "collection", label: "a debt collector's letter", area: "Debt collector letters", open: "openDebtCollectors", read: "readValidationNotice", tool: "debt_collectors", min: 5, need: /\bdebt\s+collector\b/i,
      signs: [[/\bis\s+a\s+debt\s+collector\b|\battempt\s+to\s+collect\s+a\s+debt\b/i, 3, "debt collector notice"], [/\b(itemization|as\s+of\s+[A-Z]\w+\s+\d{1,2},?\s+\d{4},?\s+you\s+owed)\b/i, 2, "itemization"],
        [/\b(dispute|call\s+or\s+write\s+to\s+us\s+by)\b/i, 1, "dispute"], [/\b(current|original)\s+creditor\b|\byou\s+owe\b/i, 1, "creditor"], [/\btotal\s+amount\s+of\s+the\s+debt\b/i, 2, "total of the debt"]] },
    { kind: "textshot", label: "a screenshot of text messages", area: "Text screenshots", open: "openTextShots", tool: "text_screenshots", min: 4,
      signs: [[/\b(imessage|text\s+message|sms|mms)\b/i, 2, "text message"], [/\b(delivered|read\s+\d{1,2}:\d{2})\b/i, 2, "delivered or read"],
        [/^\s*(today|yesterday|mon|tue|wed|thu|fri|sat|sun)\w*,?\s+\d{1,2}:\d{2}\s*(am|pm)?\s*$/im, 2, "message times"], [/\btype\s+a\s+message\b|\bmessage\s*\.\.\.?$/im, 1, "message box"]] }
  ];

  // A court filing (a complaint about a lease, a motion quoting a pay stub) is read by the case's own tools, not these
  const CAPTION = [/\b(in\s+the\s+)?(superior|state|magistrate|district|circuit|county|municipal|probate|justice|small\s+claims)\s+court\b|\bcourt\s+of\b/i,
    /\bplaintiffs?\b/i, /\bdefendants?\b/i, /\b(civil\s+action|case|cause|docket)\s+(no\.?|number|#)/i, /\bcomes?\s+now\b|\brespectfully\s+(submitted|requests?|moves?)\b/i];
  const isFiling = t => CAPTION.filter(re => re.test(t.slice(0, 3000))).length >= 3;
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
  /** A document's text, first pages first, up to `max` characters */
  const textOf = (doc, max = 12000) => ((doc && doc.pages) || []).slice(0, 6).map(pageText).join("\n").slice(0, max);

  /** The kinds a text looks like, best first: [{ kind, label, area, score, why: [words], open, read, tool }] */
  function guess(text) {
    const t = str(text);
    if (t.trim().length < 40 || isFiling(t)) return [];
    const out = [];
    for (const k of KINDS) {
      const hits = k.signs.filter(([re]) => re.test(t));
      const score = hits.reduce((a, [, w]) => a + w, 0);
      if (hits.length >= 2 && score >= k.min && (!k.need || k.need.test(t))) out.push({ kind: k.kind, label: k.label, area: k.area, score, why: hits.map(h => h[2]), open: k.open, read: k.read || "", tool: k.tool });
    }
    return out.sort((a, b) => b.score - a.score);
  }
  /** The one kind a document most looks like, or null; a kind it was marked "not this" for is skipped */
  function suggest(doc) {
    if (!doc || doc.readerDone) return null;
    const skip = new Set([].concat(doc.readerSkip || []));
    return guess(textOf(doc)).find(g => !skip.has(g.kind)) || null;
  }
  /** Marks a document read with a kind's reader, or "not this" for that kind */
  function mark(doc, kind, how) {
    if (!doc || !KINDS.some(k => k.kind === kind)) return { error: "No such kind of paper." };
    if (how === "skip") doc.readerSkip = [...new Set([].concat(doc.readerSkip || [], kind))];
    else doc.readerDone = kind;
    return { ok: true };
  }
  const byKind = kind => KINDS.find(k => k.kind === kind) || null;

  return { KINDS, isFiling, guess, suggest, mark, byKind, textOf };
});
