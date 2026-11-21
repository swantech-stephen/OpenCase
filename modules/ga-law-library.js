// Georgia law library: the 53 O.C.G.A. titles, a vetted set of commonly cited sections, and the
// Uniform Superior Court Rules. Pure data (no DOM) so server.js and tests can require() it.
// Every entry has a `source` URL where it can be checked.
//
// Verification: the 53 title names/numbers and every section listed here were checked against
// FindLaw's Georgia Code pages (the section page exists and covers the stated subject). Rule numbers
// and titles come from rulesofcivilprocedure.com/ga/uscr/ (Uniform Superior Court Rules index).
// `title` for a section is a short caption, not necessarily the official catchline wording.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GaLawLibrary = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FINDLAW = "https://codes.findlaw.com/ga/";

  // [number, name] for all 53 titles of the Official Code of Georgia Annotated
  const TITLES = [
    [1, "General Provisions"], [2, "Agriculture"], [3, "Alcoholic Beverages"], [4, "Animals"],
    [5, "Appeal and Error"], [6, "Aviation"], [7, "Banking and Finance"], [8, "Buildings and Housing"],
    [9, "Civil Practice"], [10, "Commerce and Trade"], [11, "Commercial Code"],
    [12, "Conservation and Natural Resources"], [13, "Contracts"],
    [14, "Corporations, Partnerships, and Associations"], [15, "Courts"], [16, "Crimes and Offenses"],
    [17, "Criminal Procedure"], [18, "Debtor and Creditor"], [19, "Domestic Relations"],
    [20, "Education"], [21, "Elections"], [22, "Eminent Domain"], [23, "Equity"], [24, "Evidence"],
    [25, "Fire Protection and Safety"], [26, "Food, Drugs, and Cosmetics"], [27, "Game and Fish"],
    [28, "General Assembly"], [29, "Guardian and Ward"], [30, "Handicapped Persons"], [31, "Health"],
    [32, "Highways, Bridges, and Ferries"], [33, "Insurance"], [34, "Labor and Industrial Relations"],
    [35, "Law Enforcement Officers and Agencies"], [36, "Local Government"], [37, "Mental Health"],
    [38, "Military, Emergency Management, and Veterans Affairs"], [39, "Minors"],
    [40, "Motor Vehicles and Traffic"], [41, "Nuisances"], [42, "Penal Institutions"],
    [43, "Professions and Businesses"], [44, "Property"], [45, "Public Officers and Employees"],
    [46, "Public Utilities and Public Transportation"], [47, "Retirement and Pensions"],
    [48, "Revenue and Taxation"], [49, "Social Services"], [50, "State Government"], [51, "Torts"],
    [52, "Waters of the State, Ports, and Watercraft"], [53, "Wills, Trusts, and Administration of Estates"]
  ];

  // [section number, short caption]
  const SECTIONS = [
    // Title 9 - Civil Practice: renewal, limitations
    ["9-2-61", "Renewal of action after dismissal or discontinuance"],
    ["9-3-22", "Limitation on actions to enforce statutory rights"],
    ["9-3-23", "Limitation on actions on bonds and instruments under seal"],
    ["9-3-24", "Limitation on actions on simple written contracts"],
    ["9-3-25", "Limitation on actions on implied promises and open accounts"],
    ["9-3-31", "Limitation on actions for injuries to personalty"],
    ["9-3-33", "Limitation on actions for personal injury"],
    ["9-3-51", "Limitation and repose for deficiencies in improvements to real property"],
    ["9-3-71", "Limitation on medical malpractice actions"],
    ["9-3-90", "Tolling of limitation periods for minors and persons under legal disability"],
    ["9-3-96", "Tolling of limitation period for fraud"],
    // Title 9 - Civil Practice Act (Chapter 11)
    ["9-11-3", "Commencement of action"],
    ["9-11-4", "Process"],
    ["9-11-5", "Service and filing of pleadings and other papers"],
    ["9-11-6", "Time"],
    ["9-11-7", "Pleadings allowed; form of motions"],
    ["9-11-8", "General Rules of Pleading"],
    ["9-11-9.1", "Expert affidavit in professional malpractice actions"],
    ["9-11-10", "Form of pleadings"],
    ["9-11-11.1", "Anti-SLAPP: claims arising from free speech or petitioning government"],
    ["9-11-12", "Defenses and Objections; When and How Presented"],
    ["9-11-13", "Counterclaim and crossclaim"],
    ["9-11-15", "Amended and supplemental pleadings"],
    ["9-11-16", "Pretrial procedure; formulating issues"],
    ["9-11-19", "Joinder of persons needed for just adjudication"],
    ["9-11-20", "Permissive joinder of parties"],
    ["9-11-23", "Class actions"],
    ["9-11-24", "Intervention"],
    ["9-11-26", "General Provisions Governing Discovery; Scope"],
    ["9-11-27", "Depositions before action or pending appeal"],
    ["9-11-29", "Stipulations regarding discovery procedure"],
    ["9-11-30", "Depositions upon oral examination"],
    ["9-11-31", "Depositions upon written questions"],
    ["9-11-32", "Use of depositions in court proceedings"],
    ["9-11-33", "Interrogatories to Parties"],
    ["9-11-34", "Production of Documents and Things"],
    ["9-11-35", "Physical and mental examination of persons"],
    ["9-11-36", "Requests for Admission"],
    ["9-11-37", "Failure to make discovery; sanctions"],
    ["9-11-38", "Jury trial of right"],
    ["9-11-41", "Dismissal of actions"],
    ["9-11-42", "Consolidation; separate trials"],
    ["9-11-50", "Motion for directed verdict and for judgment notwithstanding the verdict"],
    ["9-11-54", "Judgments; costs"],
    ["9-11-55", "Default"],
    ["9-11-56", "Summary Judgment"],
    ["9-11-60", "Relief from judgment or order"],
    ["9-11-65", "Injunctions"],
    ["9-11-67.1", "Prelitigation settlement offers in motor vehicle claims"],
    ["9-11-68", "Offer of settlement"],
    ["9-15-14", "Attorney's fees and expenses for frivolous or bad-faith litigation"],
    // Title 13 - Contracts
    ["13-1-1", "Contract defined"],
    ["13-3-1", "Essentials of contract"],
    ["13-5-30", "Contracts required to be in writing (statute of frauds)"],
    ["13-6-1", "Damages for Breach of Contract - In General"],
    ["13-6-11", "Expenses of litigation"],
    ["13-8-2", "Contracts against public policy"],
    // Title 51 - Torts
    ["51-1-1", "Tort Defined"],
    ["51-1-6", "Breach of legal duty; damages"],
    ["51-3-1", "Owner or occupier's liability to invitees"],
    ["51-12-5.1", "Punitive damages"],
    ["51-12-14", "Interest on unliquidated damages after written demand"],
    ["51-12-33", "Apportionment of damages"],
    // Title 44 - Property (landlord and tenant)
    ["44-7-13", "Landlord's duty to repair"],
    ["44-7-14", "Landlord's liability for failure to repair; out-of-possession landlord"],
    ["44-7-30", "Security deposits: definitions"],
    ["44-7-31", "Security deposits: escrow account or surety bond"],
    ["44-7-34", "Return of security deposit; deductions"],
    ["44-7-50", "Demand for possession (dispossessory)"],
    ["44-7-51", "Dispossessory summons; tenant response"],
    // Title 19 - Domestic Relations
    ["19-5-3", "Grounds for total divorce"],
    ["19-6-1", "Alimony"],
    ["19-6-15", "Child support guidelines"],
    ["19-9-3", "Child custody; best interest of the child"],
    // Title 24 - Evidence
    ["24-4-401", "Definition of relevant evidence"],
    ["24-4-402", "General admissibility of relevant evidence"],
    ["24-4-403", "Exclusion of relevant evidence for prejudice, confusion, or waste of time"],
    ["24-4-404", "Character evidence; other acts"],
    ["24-4-407", "Subsequent remedial measures"],
    ["24-4-408", "Compromise and offers to compromise"],
    ["24-4-409", "Payment of medical and similar expenses"],
    ["24-5-501", "Matters privileged from disclosure"],
    ["24-6-601", "Competency of witnesses"],
    ["24-6-613", "Prior statements of witnesses"],
    ["24-7-701", "Opinion testimony by lay witnesses"],
    ["24-7-702", "Expert witnesses"],
    ["24-8-801", "Hearsay definitions"],
    ["24-8-802", "Hearsay rule"],
    ["24-8-803", "Hearsay exceptions; availability of declarant immaterial"],
    ["24-8-804", "Hearsay exceptions; declarant unavailable"],
    ["24-8-807", "Residual hearsay exception"],
    ["24-9-901", "Authentication and identification"],
    ["24-9-902", "Self-authentication"],
    ["24-14-1", "Burden of proof generally"],
    // Title 11 (UCC) and Title 10 (consumer practices)
    ["11-2-201", "Formal requirements; statute of frauds for sale of goods"],
    ["11-2-314", "Implied warranty of merchantability"],
    ["11-2-315", "Implied warranty of fitness for a particular purpose"],
    ["11-2-719", "Contractual modification or limitation of remedy"],
    ["11-2-725", "Statute of limitations in contracts of sale"],
    ["10-1-393", "Unfair or deceptive practices in consumer transactions"],
    ["10-1-399", "Private actions under the Fair Business Practices Act"],
    // Appeals, interest, insurance, workers' compensation, claims against government
    ["5-6-34", "Judgments and rulings appealable"],
    ["5-6-35", "Appeals by application"],
    ["5-6-38", "Notice of appeal; time for filing"],
    ["7-4-12", "Interest on judgments"],
    ["33-4-6", "Bad faith refusal to pay insurance claim; penalty"],
    ["33-7-11", "Uninsured motorist coverage"],
    ["34-9-11", "Workers' compensation: exclusive remedy"],
    ["36-33-5", "Ante litem notice of claims against municipalities"],
    ["36-11-1", "Presentation of claims against counties"],
    ["50-21-26", "Notice of claim under the Georgia Tort Claims Act"],
    ["50-18-71", "Open Records Act: inspection of public records"]
  ];

  // [rule number, title] - Uniform Superior Court Rules (civil-practice subset)
  const RULES = [
    ["4.1", "Prohibition on Ex Parte Communications"], ["4.2", "Entry of Appearance and Pleadings"],
    ["4.3", "Withdrawal"], ["4.4", "Admission Pro Hac Vice"], ["4.10", "To Notify of Settlements and Dismissals"],
    ["4.13", "Limited Appearances"],
    ["5.1", "Prompt Completion (Discovery)"], ["5.2", "Filing Requirements (Discovery)"],
    ["5.3", "Depositions Upon Oral Examination-Duration"], ["5.4", "Early Planning Conference and Discovery Plan"],
    ["5.5", "Privilege (Discovery)"],
    ["6.1", "Filing (Motions in Civil Actions)"], ["6.2", "Reply (Motions in Civil Actions)"],
    ["6.3", "Hearing (Motions in Civil Actions)"],
    ["6.4", "Failure to Make Discovery and Motion to Compel Discovery"],
    ["6.5", "Motions for Summary Judgment"], ["6.6", "Time for Filing Summary Judgment Motions"],
    ["6.7", "Motions in Emergencies"],
    ["7.1", "Pretrial Conferences: Civil"], ["7.2", "Civil Pre-Trial Order"],
    ["8.1", "Scheduling Trials"], ["8.5", "Continuance After Scheduled for Trial"],
    ["9.1", "Virtual Events; Court Proceedings"], ["9.2", "Virtual Events; Generally"],
    ["12", "Voluntary Dismissal of Actions"], ["14", "Dismissal"], ["15", "Default Judgments"],
    ["15.1", "Garnishments"], ["16.1", "Leaves for 30 Cumulative Calendar Days or Less"],
    ["21.1", "Limitation of Access to Court Files: Motions and Orders"],
    ["21.6", "Redaction of Protected Identifiers and Filings Under Seal"],
    ["24.1", "Scope of Domestic Relations Actions"],
    ["24.2", "Financial Data Required; Scheduling and Notice of Temporary Hearing"],
    ["24.3", "Acknowledgement and Waivers"], ["24.5", "Witnesses in Domestic Relations Actions"],
    ["24.6", "Uncontested Divorce Actions"], ["24.7", "Contested Divorce Actions"],
    ["24.8", "Court Mandated Programs in Domestic Relations Cases"],
    ["24.9", "Appointment, Qualification and Role of a Guardian ad Litem"], ["24.10", "Parenting Plans"],
    ["25.1", "Recusal: Motions"],
    ["36.1", "Preparation of Documents"], ["36.4", "Signatures on Documents Filed of Record"],
    ["36.10", "Filing Requirements-Civil"], ["36.11", "Return of Service-Civil"],
    ["36.12", "Advance Costs-Civil"], ["36.16", "Electronic Filing"], ["36.17", "Sensitive Information"],
    ["36.18", "Electronic Signatures"],
    ["41.1", "Motions for New Trial: Time for Hearing"], ["46", "Special Masters"],
    ["49", "Emergency Dispossessory"]
  ];

  const USCR_INDEX = "https://rulesofcivilprocedure.com/ga/uscr/";

  function titleSlug(n, name) {
    return `title-${n}-` + name.toLowerCase().replace(/,/g, "").replace(/\s+/g, "-");
  }

  const TITLE_SLUGS = {};
  TITLES.forEach(([n, name]) => { TITLE_SLUGS[n] = titleSlug(n, name); });

  const TITLE_ENTRIES = TITLES.map(([n, name]) => ({
    id: `OCGA-TITLE-${n}`,
    citation: `O.C.G.A. Title ${n}`,
    title: `Title ${n}: ${name}`,
    jurisdiction: "Georgia",
    tag: `O.C.G.A. Title ${n}`,
    type: "title",
    titleNumber: n,
    source: `${FINDLAW}${TITLE_SLUGS[n]}/`
  }));

  const SECTION_ENTRIES = SECTIONS.map(([num, title]) => {
    const parts = num.split("-");
    const titleNumber = Number(parts[0]);
    return {
      id: `OCGA-${num}`,
      citation: `O.C.G.A. § ${num}`,
      title,
      jurisdiction: "Georgia",
      tag: `O.C.G.A. § ${num}`,
      type: "section",
      titleNumber,
      chapter: parts[1],
      section: num,
      source: `${FINDLAW}${TITLE_SLUGS[titleNumber]}/ga-code-sect-${num.replace(/\./g, "-")}/`
    };
  });

  const RULE_ENTRIES = RULES.map(([num, title]) => ({
    id: `USCR-${num}`,
    citation: `Uniform Superior Court Rule ${num}`,
    title,
    jurisdiction: "Georgia",
    tag: `Ga. Unif. Super. Ct. R. ${num}`,
    type: "rule",
    rule: num,
    aliases: [`USCR Rule ${num}`, `Uniform Superior Court Rule ${num}`],
    source: `${USCR_INDEX}rule-${num.replace(/\./g, "-")}/`
  }));

  // Whole rule sets, as single entries (the State Court rules mostly adopt the Superior Court rules)
  const RULE_SET_ENTRIES = [
    {
      id: "USCR-INDEX",
      citation: "Uniform Superior Court Rules",
      title: "Uniform Superior Court Rules (all rules)",
      jurisdiction: "Georgia",
      tag: "Uniform Superior Court Rules",
      type: "rule",
      aliases: ["USCR"],
      source: USCR_INDEX
    },
    {
      id: "USTCR-INDEX",
      citation: "Uniform State Court Rules",
      title: "Uniform State Court Rules (modifications; otherwise the Superior Court Rules apply)",
      jurisdiction: "Georgia",
      tag: "Uniform State Court Rules",
      type: "rule",
      aliases: ["State Court Rules"],
      source: "https://www.gasupreme.us/rules/amendments-to-rules/"
    }
  ];

  const ENTRIES = [...SECTION_ENTRIES, ...RULE_SET_ENTRIES, ...RULE_ENTRIES, ...TITLE_ENTRIES];

  return { ENTRIES, TITLES, SECTIONS, RULES };
});
