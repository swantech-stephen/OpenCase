// Case kinds (#790): the kinds of case OpenCase has a dedicated tool for, a guess at which one fits from what is
// already in the case, and the chosen kind (caseInfo.caseKind). Guided start shows the choice; the chat agent uses
// the case_kind tool. It names a tool; it never recommends a course of action. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseKinds = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // data: the case field that tool fills in; words: what a person might write about it.
  const KINDS = [
    { id: "cardealer", label: "Car dealer problems", detail: "No title, yo-yo financing, hidden damage or a rolled-back odometer", tool: "Car dealer problems", open: "openCarDealer", data: "carDealer", words: ["car dealer", "used car", "yo-yo", "spot delivery", "odometer", "buyers guide", "no title", "salvage title", "flood car"] },
    { id: "classaction", label: "Class action settlements", detail: "A settlement notice: file a claim, opt out or object before the deadlines", tool: "Class action settlements", open: "openClassSettlements", data: "classSettlements", words: ["class action", "settlement notice", "opt out", "class member", "data breach settlement", "claim form"] },
    { id: "defamation", label: "Defamation", detail: "Someone posted or said something false about you that hurt your reputation", tool: "Defamation", open: "openDefamation", data: "defamation", words: ["defamation", "defamed", "libel", "slander", "false review", "lies about me", "reputation", "fake review"] },
    { id: "access", label: "Disability access", detail: "A place, website, school or court that isn't accessible or won't accommodate a disability", tool: "Disability access", open: "openDisabilityAccess", data: "disabilityAccess", words: ["ada", "wheelchair", "accessible", "accessibility", "not accessible", "service dog", "americans with disabilities", "ramp", "screen reader"] },
    { id: "subscription", label: "Subscription won't cancel", detail: "A gym, app or service keeps charging after you cancelled", tool: "Subscription won't cancel", open: "openSubscriptionCancel", data: "subscriptionCancel", words: ["subscription", "cancel my membership", "gym membership", "auto-renew", "automatic renewal", "keeps charging", "recurring charge", "free trial"] },
    { id: "moving", label: "Moving company claim", detail: "Movers lost or broke your things, or won't deliver without more money", tool: "Moving company claim", open: "openMovingClaim", data: "movingClaim", words: ["moving company", "movers", "mover", "bill of lading", "household goods", "moving truck", "broke my furniture", "hostage"] },
    { id: "invoice", label: "Unpaid invoices", detail: "A client won't pay for your work: invoices, the balance, a final demand and small claims", tool: "Unpaid invoices", open: "openUnpaidInvoice", data: "unpaidInvoice", words: ["invoice", "unpaid invoice", "client won't pay", "client never paid", "freelance", "freelancer", "owed for work", "net 30"] },
    { id: "datarequests", label: "Personal data requests", detail: "Ask a company for the data it holds about you, or to delete it, and track the answer clock", tool: "Personal data requests", open: "openDataRequests", data: "dataRequests", words: ["ccpa", "gdpr", "my data", "data request", "delete my data", "data broker", "privacy request", "personal information"] },
    { id: "premises", label: "Slip and fall or dog bite", detail: "Hurt on someone's property or bitten by a dog: the owner's insurer, losses and the time limit", tool: "Slip and fall or dog bite", open: "openPremisesInjury", data: "premisesInjury", words: ["slip and fall", "slipped", "tripped", "fell at", "wet floor", "dog bite", "dog bit", "bitten by", "dog attack", "premises liability", "broken stairs"] },
    { id: "prison", label: "Prison or jail grievances", detail: "Use every grievance level on time before suing; track appeals and what's exhausted", tool: "Prison or jail grievances", open: "openPrisonGrievance", data: "prisonGrievance", words: ["prison", "jail", "inmate", "incarcerated", "grievance", "correctional", "corrections officer", "solitary", "exhaustion", "pretrial detainee"] },
    { id: "paternity", label: "Paternity", detail: "Establish a child's legal father: acknowledgment, DNA test, the agency and the order", tool: "Paternity", open: "openPaternity", data: "paternity", words: ["paternity", "parentage", "dna test", "legitimation", "legitimate my child", "acknowledgment of paternity", "baby's father", "baby daddy", "who the father is"] },
    { id: "guardianship", label: "Guardianship", detail: "Asking to be guardian, or facing a petition: options, notice, rights, inventory and reports", tool: "Guardianship", open: "openGuardianship", data: "guardianship", words: ["guardianship", "guardian for", "conservatorship", "conservator", "incapacitated", "dementia", "letters of guardianship"] },
    { id: "divorce", label: "Divorce on your own", detail: "Residency, the papers, deadlines, and property and debts split marital or separate", tool: "Divorce on your own", open: "openDivorce", data: "divorce", words: ["divorce", "dissolution of marriage", "my spouse filed", "my husband filed", "my wife filed", "separation agreement", "marital property", "marital settlement", "uncontested divorce", "contested divorce"] },
    { id: "va", label: "VA benefits decision review", detail: "Pick a review lane, keep the one-year date, and track each issue's evidence", tool: "VA benefits decision review", open: "openVaAppeal", data: "vaAppeal", words: ["veterans affairs", "va decision", "va denied", "service connection", "service-connected", "service connected", "higher-level review", "supplemental claim", "board of veterans", "va rating", "va disability"] },
    { id: "whistleblower", label: "Whistleblower retaliation", detail: "Punished at work for reporting: the laws and their short deadlines", tool: "Whistleblower retaliation", open: "openWhistleblower", data: "whistleblower", words: ["whistleblower", "whistleblowing", "retaliation", "retaliated", "fired for reporting", "after i reported", "reported to osha"] },
    { id: "robocalls", label: "Robocalls and junk texts", detail: "Log the calls, see which may count under the TCPA, and draft a demand", tool: "Robocalls and junk texts", open: "openRobocalls", data: "robocalls", words: ["robocall", "robocalls", "do not call", "spam calls", "spam texts", "tcpa", "prerecorded", "telemarketer", "telemarketing"] },
    { id: "scra", label: "Servicemember protections (SCRA)", detail: "Active duty: stay a case, 6% interest, end a lease, default, eviction and foreclosure", tool: "Servicemember protections (SCRA)", open: "openScra", data: "scra", words: ["active duty", "deployed", "deploying", "deployment", "pcs orders", "servicemember", "scra", "military orders", "national guard"] },
    { id: "lockout", label: "Locked out by a landlord", detail: "Locks changed, belongings removed or utilities shut off without a court order", tool: "Locked out by a landlord", open: "openIllegalLockout", data: "lockout", words: ["locked me out", "locked out", "changed the locks", "changed my locks", "self-help eviction", "illegal eviction", "shut off my", "cut off my", "threw out my"] },
    { id: "eviction", label: "Eviction", detail: "A landlord is trying to remove a tenant.", tool: "Eviction", open: "openEviction", data: "eviction", words: ["evict", "dispossess", "writ of possession", "unlawful detainer", "landlord"] },
    { id: "debt", label: "Debt collection", detail: "A creditor or debt buyer sued over a debt.", tool: "Debt collection defense", open: "openDebtDefense", data: "debtCase", words: ["debt", "collection", "creditor", "credit card", "account stated", "fdcpa"] },
    { id: "deposit", label: "Security deposit", detail: "A landlord kept some or all of a deposit.", tool: "Security deposit", open: "openSecurityDeposit", data: "securityDeposit", words: ["security deposit", "deposit"] },
    { id: "leave", label: "Medical leave or pregnancy accommodation", detail: "Leave denied, or let go for taking it (FMLA)", tool: "Medical leave or pregnancy accommodation", open: "openMedicalLeave", data: "medicalLeave", words: ["fmla", "medical leave", "family leave", "maternity leave", "pregnancy accommodation", "pwfa", "leave of absence"] },
    { id: "misclass", label: "Misclassified as a contractor", detail: "Paid on a 1099 but treated like an employee", tool: "Misclassified as a contractor", open: "openMisclassification", data: "misclassification", words: ["1099", "independent contractor", "misclassified", "misclassification", "gig worker", "ss-8", "contractor not employee"] },
    { id: "wages", label: "Unpaid wages", detail: "An employer didn't pay wages or overtime.", tool: "Unpaid wages", open: "openWageClaim", data: "wageClaim", words: ["wage", "overtime", "flsa", "paycheck", "minimum wage"] },
    { id: "discrimination", label: "Job discrimination", detail: "A charge with the EEOC or a state agency.", tool: "Job discrimination charge", open: "openAgencyCharge", data: "agencyCharge", words: ["discriminat", "retaliat", "eeoc", "title vii", "harass", "ada ", "adea"] },
    { id: "screening", label: "Screening report errors", detail: "Turned down for an apartment or job because of a wrong background or tenant screening report", tool: "Screening report errors", open: "openScreeningReport", data: "screeningReport", words: ["tenant screening", "screening report", "screening company", "rental application", "adverse action", "background report", "denied the apartment", "turned down for the apartment"] },
    { id: "credit", label: "Credit report error", detail: "A wrong item on a credit report.", tool: "Credit report dispute", open: "openCreditDispute", data: "creditDisputes", words: ["credit report", "fcra", "equifax", "experian", "transunion"] },
    { id: "rentalcar", label: "Rental car damage claim", detail: "The rental company bills you for damage, loss of use or fees", tool: "Rental car damage claim", open: "openRentalCar", data: "rentalCar", words: ["rental car", "car rental", "rented car", "rented a car", "loss of use", "damage recovery", "collision damage waiver"] },
    { id: "caraccident", label: "Car accident damage", detail: "Another driver damaged your car and won't pay", tool: "Car accident damage", open: "openCarAccident", data: "carAccident", words: ["car accident", "car wreck", "rear-ended", "rear ended", "hit my car", "fender bender", "crash report", "totaled", "damaged my car", "other driver"] },
    { id: "healthappeal", label: "Health insurance denial", detail: "Appeal a denied treatment, drug or claim", tool: "Health insurance denial", open: "openHealthAppeal", data: "healthAppeal", words: ["health insurance", "health plan", "prior authorization", "medically necessary", "medicare advantage", "external review", "denied coverage", "formulary", "medicaid plan"] },
    { id: "insurance", label: "Insurance claim", detail: "A claim an insurer delayed, underpaid or denied.", tool: "Insurance claim", open: "openInsuranceClaim", data: "insuranceClaim", words: ["insurance", "insurer", "adjuster", "bad faith", "policy"] },
    { id: "autorepair", label: "Auto repair shop dispute", detail: "Over the estimate, work you didn't approve, or the shop is holding your car", tool: "Auto repair shop dispute", open: "openAutoRepair", data: "autoRepair", words: ["mechanic", "repair shop", "auto shop", "body shop", "over the estimate", "more than the estimate", "transmission"] },
    { id: "vehicle", label: "Car with repeat repairs", detail: "A vehicle that keeps going back to the shop (lemon law).", tool: "Vehicle repairs and lemon law", open: "openVehicleClaim", data: "vehicleClaim", words: ["lemon", "vehicle", "dealership", "repair order", "car"] },
    { id: "medical", label: "Medical bills", detail: "Hospital or doctor bills: errors, financial assistance, surprise bills.", tool: "Medical bills", open: "openMedicalBills", data: "medicalBills", words: ["medical bill", "hospital", "charity care", "surprise bill", "itemized"] },
    { id: "homelien", label: "Lien on my home", detail: "A contractor or supplier recorded a mechanic's lien", tool: "Lien on my home", open: "openHomeLien", data: "homeLien", words: ["mechanic's lien", "mechanics lien", "construction lien", "lien on my house", "lien on my home", "lien waiver", "materialman"] },
    { id: "contractor", label: "Contractor or home repair", detail: "A contractor took money and didn't finish, or the work has to be redone", tool: "Contractor dispute", open: "openContractorDispute", data: "contractorDispute", words: ["contractor", "roofer", "remodel", "renovation", "workmanship", "home repair", "handyman"] },
    { id: "unemployment", label: "Unemployment benefits", detail: "Benefits were denied and you want to appeal", tool: "Unemployment appeal", open: "openUnemploymentAppeal", data: "unemployment", words: ["unemployment", "benefits denied", "jobless", "claims examiner", "misconduct"] },
    { id: "hoa", label: "HOA or condo association", detail: "Fines, violation letters, assessments or a lien from an association", tool: "HOA dispute", open: "openHoaDispute", data: "hoa", words: ["hoa", "homeowners association", "condo association", "covenant", "assessment", "architectural"] },
    { id: "irs", label: "IRS notice", detail: "A letter from the IRS: a proposed change, a bill, a levy or a notice of deficiency", tool: "IRS notice", open: "openIrsNotice", data: "irsNotice", words: ["irs", "internal revenue", "cp2000", "cp14", "cp504", "notice of deficiency", "tax court", "back taxes", "tax bill", "intent to levy"] },
    { id: "police", label: "Police misconduct", detail: "Excessive force, an unlawful search or arrest, or abusive officers", tool: "Police misconduct", open: "openPoliceMisconduct", data: "policeMisconduct", words: ["excessive force", "police brutality", "police officer", "badge number", "body camera", "bodycam", "internal affairs", "unlawful search", "false arrest", "tased", "handcuff", "police report"] },
    { id: "government", label: "Claim against a government", detail: "Hurt or damaged by a city, county, school district, State or federal agency: a notice of claim may be due first", tool: "Before you sue: notices and affidavits", open: "openPresuitNotices", data: "presuit", words: ["pothole", "city bus", "police car", "notice of claim", "ante litem", "tort claims act", "public entity", "government vehicle", "sovereign immunity", "school bus", "city truck", "county road"] },
    { id: "product", label: "Defective product or warranty", detail: "Something you bought broke and the seller won't fix it", tool: "Defective product or warranty", open: "openProductWarranty", data: "productWarranty", words: ["warranty", "defective", "manufacturer", "appliance", "broke after", "stopped working", "recall", "merchantability"] },
    { id: "marketplace", label: "Online marketplace purchase", detail: "eBay, Amazon, Etsy or Marketplace order that never came or wasn't as described", tool: "Online marketplace purchase", open: "openOnlinePurchase", data: "onlinePurchase", words: ["ebay", "etsy", "marketplace", "offerup", "mercari", "a-to-z", "not as described", "the seller", "bought online", "ordered online"] },
    { id: "chargeback", label: "Card charge dispute", detail: "A charge never received, not as described or not authorized", tool: "Card billing dispute", open: "openBillingDispute", data: "billingDisputes", words: ["chargeback", "billing error", "disputed charge", "unauthorized charge", "never delivered", "refund"] },
    { id: "storage", label: "Storage unit lien sale", detail: "The facility says you owe rent and will auction what's in your unit", tool: "Storage unit lien sale", open: "openStorageLien", data: "storageLien", words: ["storage unit", "storage facility", "self storage", "self-storage", "lien sale", "auction my unit", "auction my stuff"] },
    { id: "repossession", label: "Car repossession", detail: "A repossessed car, or a deficiency bill after the sale", tool: "Car repossession", open: "openRepossession", data: "repossession", words: ["repossess", "repo", "deficiency", "repossession"] },
    { id: "repairs", label: "Repairs for a tenant", detail: "A landlord who won't fix heat, water, leaks, mold or pests", tool: "Tenant repairs", open: "openTenantRepairs", data: "tenantRepairs", words: ["won't fix", "repairs", "mold", "habitab", "leak", "no heat", "pests", "roaches"] },
    { id: "record", label: "Clearing a criminal record", detail: "Record restriction, sealing or expungement of an arrest or conviction", tool: "Clear a record", open: "openRecordRestriction", data: "recordRestriction", words: ["expunge", "expunction", "record restriction", "seal my record", "criminal record", "background check", "arrest record"] },
    { id: "identity", label: "Identity theft", detail: "Accounts or charges someone opened or made in your name", tool: "Identity theft", open: "openIdentityTheft", data: "identityTheft", words: ["identity theft", "stole my identity", "in my name", "fraudulent account", "didn't open"] },
    { id: "disability", label: "Social Security disability appeal", detail: "A denied SSDI or SSI claim: reconsideration, hearing and medical records", tool: "Disability appeal", open: "openDisabilityAppeal", data: "disabilityAppeal", words: ["ssdi", "ssi", "social security", "disability claim", "disability benefits", "administrative law judge"] },
    { id: "benefits", label: "Public benefits hearing", detail: "SNAP, Medicaid, TANF or housing assistance denied, cut or ended", tool: "Benefits hearing", open: "openBenefitsHearing", data: "benefitsHearing", words: ["food stamps", "snap", "medicaid", "tanf", "fair hearing", "section 8", "benefits cut", "benefits were cut"] },
    { id: "name", label: "Name change", detail: "A court order changing an adult's or a child's name", tool: "Name change", open: "openNameChange", data: "nameChange", words: ["change my name", "name change", "change her name", "change his name", "change their name", "child's name"] },
    { id: "collector", label: "Debt collector calls", detail: "A collector is calling or writing, and no one has sued yet", tool: "Debt collector letters", open: "openDebtCollectors", data: "debtCollectors", words: ["debt collector", "collection agency", "collector calling", "collection calls", "keeps calling", "validation letter", "validate the debt"] },
    { id: "support", label: "Child support change", detail: "Raise or lower child support after income or parenting time changed", tool: "Child support change", open: "openChildSupport", data: "childSupport", words: ["child support", "support order", "lower my support", "raise support", "modify support", "modification of support"] },
    { id: "estate", label: "Small estate", detail: "Collect a loved one's bank account, car or wages without full probate", tool: "Small estate", open: "openSmallEstate", data: "smallEstate", words: ["small estate", "passed away", "died", "probate", "heir", "inherit", "estate of", "death certificate"] },
    { id: "workcomp", label: "Workers' comp", detail: "Hurt at work: notice, the claim and a denial", tool: "Workers' comp claim", open: "openWorkersComp", data: "workersComp", words: ["workers comp", "workers' comp", "workers compensation", "hurt at work", "injured at work", "on the job injury", "work injury"] },
    { id: "overpay", label: "Benefit overpayment", detail: "Told you were overpaid and must pay it back", tool: "Benefit overpayment", open: "openOverpayment", data: "overpayment", words: ["overpaid", "overpayment", "pay it back", "pay back benefits", "waiver of overpayment", "ssa-632", "recovery of overpayment"] },
    { id: "neighbor", label: "Neighbor dispute", detail: "A tree, fence, water, noise or property line problem", tool: "Neighbor dispute", open: "openNeighborDispute", data: "neighborDispute", words: ["neighbor", "neighbour", "property line", "fence", "tree fell", "fallen tree", "drainage", "barking", "encroach"] },
    { id: "traffic", label: "Traffic ticket", detail: "A ticket, a court date or a missed date", tool: "Traffic ticket", open: "openTrafficTicket", data: "trafficTicket", words: ["traffic ticket", "speeding ticket", "traffic citation", "ran a red light", "red light camera", "radar", "points on my license", "traffic court", "plead not guilty to the ticket"] },
    { id: "courtdebt", label: "Court fines and fees", detail: "Can't pay a ticket, fines or court costs", tool: "Court fines and fees", open: "openCourtDebt", data: "courtDebt", words: ["traffic ticket", "court fines", "court costs", "court fees", "failure to pay", "payment plan", "license suspended", "suspended license", "community service"] },
    { id: "utility", label: "Utility shutoff", detail: "Power, gas or water is being shut off", tool: "Utility shutoff", open: "openUtilityShutoff", data: "utilityShutoff", words: ["shutoff", "shut off", "disconnection notice", "disconnect", "power company", "electric bill", "gas bill", "water bill", "liheap"] },
    { id: "towed", label: "Towed car", detail: "A car was towed or impounded", tool: "Towed car", open: "openTowedCar", data: "towedCar", words: ["towed", "tow truck", "tow company", "impound", "impounded", "towing", "storage fee"] },
    { id: "airline", label: "Airline refund", detail: "A canceled or delayed flight, bumping or a bag problem", tool: "Airline refunds and delays", open: "openAirlineRefund", data: "airlineRefund", words: ["airline", "flight", "canceled flight", "cancelled flight", "luggage", "baggage", "bumped", "voucher"] },
    { id: "studentloans", label: "Student loans", detail: "Student loans in default, garnishment or collection", tool: "Student loans", open: "openStudentLoans", data: "studentLoans", words: ["student loan", "student loans", "servicer", "navient", "nelnet", "sallie mae", "fafsa", "loan rehabilitation", "treasury offset"] },
    { id: "schooldiscipline", label: "School discipline", detail: "A suspension, expulsion or school hearing", tool: "School discipline", open: "openSchoolDiscipline", data: "schoolDiscipline", words: ["suspended", "suspension", "expelled", "expulsion", "expel", "alternative school", "disciplinary hearing", "manifestation determination", "code of conduct"] },
    { id: "sped", label: "Special education", detail: "A child needs an evaluation, IEP or 504 plan", tool: "Special education", open: "openSpecialEducation", data: "specialEducation", words: ["iep", "504 plan", "special education", "special ed", "evaluation for my child", "learning disability", "school district", "my son's school", "my daughter's school"] },
    { id: "elder", label: "Elder financial exploitation", detail: "An older relative is losing money to someone", tool: "Elder financial exploitation", open: "openElderExploitation", data: "elderExploitation", words: ["elder abuse", "elderly", "my mother's account", "my father's account", "power of attorney", "adult protective services", "caregiver", "grandmother", "grandfather"] },
    { id: "scam", label: "Scam or fraud loss", detail: "Money lost to a scam or account takeover", tool: "Scam or fraud loss", open: "openScamLoss", data: "scamLoss", words: ["scam", "scammed", "scammer", "fraud", "zelle", "gift cards", "wire transfer", "crypto"] },
    { id: "fairhousing", label: "Fair housing", detail: "Housing discrimination or a refused accommodation", tool: "Fair housing", open: "openFairHousing", data: "fairHousing", words: ["discrimination", "discriminated", "fair housing", "support animal", "service animal", "accommodation", "hud", "refused to rent"] },
    { id: "nursinghome", label: "Nursing home or assisted living", detail: "Care problems or a discharge notice", tool: "Nursing home or assisted living", open: "openNursingHome", data: "nursingHome", words: ["nursing home", "assisted living", "bedsore", "bedsores", "resident", "ombudsman", "elder", "discharge"] },
    { id: "takedown", label: "Get something taken down", detail: "Images, fake accounts or posts online", tool: "Get something taken down", open: "openContentTakedown", data: "contentTakedown", words: ["taken down", "take down", "takedown", "fake account", "impersonat", "revenge porn", "dmca", "nudes", "posted my"] },
    { id: "foreclosure", label: "Mortgage foreclosure", detail: "Behind on the mortgage or a sale date", tool: "Mortgage foreclosure", open: "openForeclosure", data: "foreclosure", words: ["foreclosure", "foreclose", "mortgage", "loan modification", "servicer", "sale date", "behind on my house"] },
    { id: "protection", label: "Protection order", detail: "A protective or restraining order.", tool: "Protection order", open: "openCivilProtection", data: "civilProtection", words: ["protective order", "restraining order", "stalking", "family violence", "protection order"] },
    { id: "custody", label: "Custody or parenting time", detail: "A parenting schedule, decisions and exchanges.", tool: "Parenting plan", open: "openParentingPlan", data: "parenting", words: ["custody", "parenting time", "visitation", "parenting plan"] },
    { id: "small-claims", label: "Small claims", detail: "A smaller money case in small claims or magistrate court.", tool: "Small claims", open: "openSmallClaims", data: "", words: ["small claims", "magistrate"] },
    { id: "garnishment", label: "My money was garnished", detail: "A bank account or paycheck is garnished or frozen", tool: "Protect my money from garnishment", open: "openGarnishmentExemptions", data: "garnishment", words: ["garnished my", "garnishing my", "garnishment of my", "bank levy", "levied my", "frozen account", "froze my", "account was frozen", "claim of exemption", "exempt from garnishment"] },
    { id: "judgment", label: "Collecting a judgment", detail: "A judgment was entered and hasn't been paid.", tool: "Collect a judgment", open: "openJudgmentCollection", data: "judgment", words: ["garnish", "collect the judgment", "judgment debtor"] },
    { id: "bankruptcy", label: "Bankruptcy", detail: "A party filed for bankruptcy.", tool: "Bankruptcy", open: "openBankruptcy", data: "bankruptcy", words: ["bankrupt", "automatic stay", "chapter 7", "chapter 13"] },
    { id: "other", label: "Something else", detail: "Start by telling the story in the case interview.", tool: "Case interview", open: "openCaseInterview", data: "", words: [] }
  ];

  const str = v => (v == null ? "" : String(v)).trim();
  const byId = id => KINDS.find(k => k.id === str(id)) || null;

  function hasData(v) {
    if (!v) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object") return Object.keys(v).some(k => { const x = v[k]; return Array.isArray(x) ? x.length > 0 : x !== "" && x != null && x !== false; });
    return Boolean(v);
  }

  /** The words a guess is made from: case details and the claims. */
  function caseText(caseData) {
    const c = caseData || {};
    const info = c.caseInfo || {};
    const parts = [info.caseType, info.title, info.court, info.summary, info.plaintiff, info.defendant];
    (Array.isArray(c.counts) ? c.counts : []).forEach(n => parts.push(n && (n.title || n.name), n && n.description));
    return parts.map(str).join(" ").toLowerCase();
  }

  /**
   * Guesses the kind of case. Data a tool already holds counts first; then words in the case details and claims.
   * Returns { id, reason } or null.
   */
  function suggest(caseData) {
    const c = caseData || {};
    for (const k of KINDS) if (k.data && hasData(c[k.data])) return { id: k.id, reason: `The case already has ${k.tool.toLowerCase()} details.` };
    if (c.caseInfo && c.caseInfo.smallClaims && c.caseInfo.smallClaims.on) return { id: "small-claims", reason: "The case is marked as small claims." };
    const text = caseText(c);
    if (!text.trim()) return null;
    // A word matches at the start of a word ("discriminat" finds "discrimination"; "car" doesn't find "card")
    const has = w => new RegExp(`\\b${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${/[a-z]$/.test(w.trim()) && w.trim().length <= 4 ? "s?\\b" : ""}`).test(text);
    let best = null;
    KINDS.forEach(k => {
      const hits = k.words.filter(has).length;
      if (hits && (!best || hits > best.hits)) best = { id: k.id, hits, word: k.words.find(has) };
    });
    return best ? { id: best.id, reason: `The case details mention "${best.word.trim()}".` } : null;
  }

  function current(caseData) {
    return byId(caseData && caseData.caseInfo && caseData.caseInfo.caseKind);
  }

  /** Stores the kind. Returns true when it changed; throws on an unknown id. An empty id clears it. */
  function set(caseData, id) {
    const v = str(id);
    if (v && !byId(v)) throw new Error(`Unknown kind of case "${v}". Kinds: ${KINDS.map(k => k.id).join(", ")}.`);
    if (!caseData.caseInfo || typeof caseData.caseInfo !== "object") caseData.caseInfo = {};
    if (str(caseData.caseInfo.caseKind) === v) return false;
    if (v) caseData.caseInfo.caseKind = v; else delete caseData.caseInfo.caseKind;
    return true;
  }

  function list() { return KINDS.map(k => ({ id: k.id, label: k.label, detail: k.detail, tool: k.tool, open: k.open })); }

  return { KINDS, list, byId, suggest, current, set, caseText };
});
