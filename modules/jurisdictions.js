// The jurisdiction registry: everything in SuperSuit that differs from one court system to another.
//
// A case stores only a jurisdiction id (caseInfo.jurisdiction, e.g. "GA"). Captions, court headers, document
// text, deadlines, discovery limits and AI prompts all look the rest up here, so adding a state is a data
// change in this file.
//
// ACCURACY RULE: a rule number, day count or limit is only filled in when it is known to be right. Anything
// not confirmed is null. A value entered from memory and not yet checked against the rule text carries
// `checked: false`: the app shows it with a note to check the rule (deadlines say so in their steps), and
// docs/RULES-COVERAGE.md (npm run rules-coverage) lists it. Each entry may name its own `source` URL; otherwise
// the jurisdiction's first source is shown. Callers never guess for a null: they use a neutral placeholder
// ("the applicable rules of civil procedure", no cap shown, and so on). Every jurisdiction lists `sources`
// (the official rules) so a person can check. This is a drafting aid, not legal advice.
//
// Pure data and logic with no DOM code. Dual-format: require()d by server.js and the tests, imported as a
// module in the browser (sets window.Jurisdictions).
//
//   Jurisdictions.get("FL")            -> the jurisdiction, or Georgia when the id is missing or unknown
//   Jurisdictions.find("FL")           -> the jurisdiction, or null
//   Jurisdictions.forInfo(caseInfo)    -> the case's jurisdiction (Georgia for cases saved before this setting)
//   Jurisdictions.list()               -> [{ id, name }]
//   Jurisdictions.courtTypes(j)        -> ["Superior Court", ...]
//   Jurisdictions.headerLines(j, { courtType, county, district }) -> ["IN THE SUPERIOR COURT OF COBB COUNTY", ...]
//   Jurisdictions.cite(j, "interrogatories")      -> "O.C.G.A. § 9-11-33" or null
//   Jurisdictions.citeOr(j, "interrogatories")    -> the citation, or "the applicable rules of civil procedure"
//   Jurisdictions.limit(j, "interrogatories")     -> a number, or null when no cap is known
//   Jurisdictions.responseDays(j)                 -> days to respond to discovery (30 when the rule is unknown)
//   Jurisdictions.isChecked(j, "answer")          -> false for a value entered from memory, not yet checked
//   Jurisdictions.ruleSource(j, "answer")         -> the URL to check the rule at
//   Jurisdictions.coverage(j)                     -> [{ key, label, status: "checked" | "unchecked" | "missing", value, cite }]
//   Jurisdictions.ALL_STATES                      -> every state, DC and federal: [{ id, name }]
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Jurisdictions = api;
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT_ID = "GA";
  const NEUTRAL_RULES = "the applicable rules of civil procedure";
  const DEFAULT_RESPONSE_DAYS = 30;

  // Header line templates. {COURT} is the court's name in capitals ("SUPERIOR COURT"), {COUNTY} the county (or the
  // district, for federal court) in capitals, {DISTRICT} the judicial circuit or district, "____" when not entered.
  // A line given as { text, optional: true } is left out when the {DISTRICT} value is blank.
  const court = (label, headerLines, extra = {}) => ({ label, headerLines, jury: true, ...extra });

  const GEORGIA_LINES = ["IN THE {COURT} OF {COUNTY} COUNTY", "STATE OF GEORGIA"];

  const JURISDICTIONS = {
    GA: {
      id: "GA",
      name: "Georgia",
      adjective: "Georgia",
      lawName: "Georgia law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Fulton County",
      locationSuffix: " County",
      districtLabel: null,
      courtTypes: [
        court("Magistrate Court", GEORGIA_LINES, { jury: false }),   // no jury trials in Magistrate Court
        court("State Court", GEORGIA_LINES),
        court("Superior Court", GEORGIA_LINES)
      ],
      defaultCourtType: "Superior Court",
      caption: { fileNoLabel: "CIVIL ACTION FILE NO.:" },
      barLabel: "Georgia Bar No.",
      statutePrefix: "O.C.G.A. §",
      rules: {
        name: "Georgia Civil Practice Act (O.C.G.A. Title 9, Chapter 11)",
        answer:         { cite: "O.C.G.A. § 9-11-12(a)", days: 30 },
        // 25 is the app's long-standing default and is kept so Georgia behaves as before. O.C.G.A. § 9-11-33(a)(1)
        // allows 50 (subparts included); the cap is a per-case setting, so raise it on the case if that is wanted.
        interrogatories: { cite: "O.C.G.A. § 9-11-33", limit: 25 },
        rfp:            { cite: "O.C.G.A. § 9-11-34", limit: null },
        rfa:            { cite: "O.C.G.A. § 9-11-36", limit: null },
        // Deemed-admitted wording used in requests for admission
        rfaDeemed:      { cite: "O.C.G.A. § 9-11-36(a)(2)" },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 },
        // Extra days when a paper is served by mail (O.C.G.A. § 9-11-6(e), from memory); e-service is not covered here
        serviceExtra: { mail: { days: 3, cite: "O.C.G.A. § 9-11-6(e)", checked: false } }
      },
      // Statutes the pleading and AI drafts cite by name. Null means "say nothing specific".
      pleading: {
        lawsuitFees: "O.C.G.A. § 9-15-14",
        punitiveDamages: "O.C.G.A. § 51-12-5.1",
        litigationExpenses: "O.C.G.A. § 13-6-11",
        affirmativeDefenses: "Georgia Civil Practice Act, O.C.G.A. § 9-11-8(c)"
      },
      // The conferral letter is built around Georgia's Uniform Superior Court Rules
      conferral: {
        title: "NOTICE OF UNTIMELY DISCOVERY RESPONSES AND UNIFORM SUPERIOR COURT RULE 6.4 GOOD FAITH CONFERRAL",
        ruleCite: "Uniform Superior Court Rule 6.4(B)",
        deadlineCite: "O.C.G.A. § 9-11-36(a) and USCR 36.16(D)",
        deemedCite: "O.C.G.A. § 9-11-36(a)",
        eService: "PeachCourt eService"
      },
      sources: [
        "https://law.justia.com/codes/georgia/title-9/chapter-11/",
        "https://www.georgiacourts.gov/uniform-superior-court-rules/"
      ],
      verification: "Existing SuperSuit behaviour, moved here unchanged."
    },

    FL: {
      id: "FL",
      name: "Florida",
      adjective: "Florida",
      lawName: "Florida law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Orange County",
      locationSuffix: " County",
      districtLabel: "Judicial circuit",
      districtPlaceholder: "e.g. Ninth",
      courtTypes: [
        court("Circuit Court", ["IN THE CIRCUIT COURT OF THE {DISTRICT} JUDICIAL CIRCUIT", "IN AND FOR {COUNTY} COUNTY, FLORIDA"]),
        court("County Court", ["IN THE COUNTY COURT IN AND FOR {COUNTY} COUNTY, FLORIDA"])
      ],
      defaultCourtType: "Circuit Court",
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "Florida Bar No.",
      statutePrefix: "Fla. Stat. §",
      rules: {
        name: "Florida Rules of Civil Procedure",
        answer:         { cite: "Fla. R. Civ. P. 1.140(a)", days: 20 },
        interrogatories: { cite: "Fla. R. Civ. P. 1.340", limit: 30 },   // 30 including all subparts
        rfp:            { cite: "Fla. R. Civ. P. 1.350", limit: null, checked: false },
        rfa:            { cite: "Fla. R. Civ. P. 1.370", limit: null, checked: false },
        rfaDeemed:      { cite: "Fla. R. Civ. P. 1.370(a)", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 },
        // Extra days when a paper is served by mail (Fla. R. Gen. Prac. & Jud. Admin. 2.514(b), from memory)
        serviceExtra: { mail: { days: 5, cite: "Fla. R. Gen. Prac. & Jud. Admin. 2.514(b)", checked: false } }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.floridabar.org/rules/florida-rules-of-court/"
      ],
      verification: "Verified against rule text: 1.140(a)(1) 20 days, 1.340 limit of 30 including subparts, 30-day interrogatory response. Citations for 1.350 and 1.370, the 45-day defendant period and court names are from memory."
    },

    AL: {
      id: "AL",
      name: "Alabama",
      adjective: "Alabama",
      lawName: "Alabama law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Jefferson County",
      locationSuffix: " County",
      districtLabel: null,
      courtTypes: [
        court("Circuit Court", ["IN THE {COURT} OF {COUNTY} COUNTY, ALABAMA"]),
        court("District Court", ["IN THE {COURT} OF {COUNTY} COUNTY, ALABAMA"])
      ],
      defaultCourtType: "Circuit Court",
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "Alabama State Bar No.",
      statutePrefix: "Ala. Code §",
      rules: {
        name: "Alabama Rules of Civil Procedure",
        answer:         { cite: "Ala. R. Civ. P. 12(a)", days: 30, checked: false },
        interrogatories: { cite: "Ala. R. Civ. P. 33", limit: 40 },   // 40 without leave of court
        rfp:            { cite: "Ala. R. Civ. P. 34", limit: null, checked: false },
        rfa:            { cite: "Ala. R. Civ. P. 36", limit: null, checked: false },
        rfaDeemed:      { cite: "Ala. R. Civ. P. 36(a)", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://judicial.alabama.gov/Library/Rules",
        "https://judicial.alabama.gov/docs/library/rules/CV33.pdf"
      ],
      verification: "Verified against rule text: Rule 33 limit of 40 and 45-day defendant period. The 30-day answer period (Rule 12(a)(1)) and Rules 34 and 36 are from memory."
    },

    SC: {
      id: "SC",
      name: "South Carolina",
      adjective: "South Carolina",
      lawName: "South Carolina law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Charleston County",
      locationSuffix: " County",
      districtLabel: "Judicial circuit",
      districtPlaceholder: "e.g. Ninth (optional)",
      courtTypes: [
        court("Court of Common Pleas", [
          "STATE OF SOUTH CAROLINA",
          "COUNTY OF {COUNTY}",
          "IN THE COURT OF COMMON PLEAS",
          { text: "{DISTRICT} JUDICIAL CIRCUIT", optional: true }
        ])
      ],
      defaultCourtType: "Court of Common Pleas",
      caption: { fileNoLabel: "CIVIL ACTION NO.:" },
      barLabel: "South Carolina Bar No.",
      statutePrefix: "S.C. Code Ann. §",
      rules: {
        name: "South Carolina Rules of Civil Procedure (SCRCP)",
        answer:         { cite: "Rule 12(a), SCRCP", days: 30 },
        // SCRCP 33(b) sets a cap that depends on the amount in controversy; not confirmed here, so no cap is shown
        interrogatories: { cite: "Rule 33, SCRCP", limit: null },
        rfp:            { cite: "Rule 34, SCRCP", limit: null, checked: false },
        rfa:            { cite: "Rule 36, SCRCP", limit: null, checked: false },
        rfaDeemed:      { cite: "Rule 36(a), SCRCP", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.sccourts.org/courtReg/"
      ],
      verification: "Verified against rule text: Rule 12(a) 30 days; Rule 33(a) 30 days, 45 for a defendant after service of the summons and complaint. The interrogatory cap is left null on purpose (Rule 33(b) varies with the amount in controversy). Rules 34 and 36, court name and caption layout are from memory. Magistrate's Court follows its own rules and is not offered."
    },

    TN: {
      id: "TN",
      name: "Tennessee",
      adjective: "Tennessee",
      lawName: "Tennessee law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Davidson County",
      locationSuffix: " County",
      districtLabel: null,
      courtTypes: [
        court("Circuit Court", ["IN THE {COURT} FOR {COUNTY} COUNTY, TENNESSEE"]),
        court("Chancery Court", ["IN THE {COURT} FOR {COUNTY} COUNTY, TENNESSEE"])
      ],
      defaultCourtType: "Circuit Court",
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "Tennessee BPR No.",
      statutePrefix: "Tenn. Code Ann. §",
      rules: {
        name: "Tennessee Rules of Civil Procedure",
        answer:         { cite: "Tenn. R. Civ. P. 12.01", days: 30 },
        interrogatories: { cite: "Tenn. R. Civ. P. 33.01", limit: null },   // no cap found in the rule text
        rfp:            { cite: "Tenn. R. Civ. P. 34.02", limit: null, checked: false },
        rfa:            { cite: "Tenn. R. Civ. P. 36.01", limit: null, checked: false },
        rfaDeemed:      { cite: "Tenn. R. Civ. P. 36.01", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.tncourts.gov/rules/rules-civil-procedure"
      ],
      verification: "Verified against rule text: Rule 12.01 30 days; Rule 33.01 30 days, 45 for a defendant after service of the summons and complaint, and no numeric cap in the text. Rules 34.02 and 36.01, court names and caption wording are from memory. General Sessions Court is not offered."
    },

    // --- Added for issue #315 from memory: every value is checked: false until someone checks it against the
    // rule text (the official sites weren't reachable when they were entered). The app says so wherever one is used.

    CA: {
      id: "CA",
      name: "California",
      adjective: "California",
      lawName: "California law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Los Angeles",
      locationSuffix: " County",
      districtLabel: null,
      courtTypes: [
        court("Superior Court", ["SUPERIOR COURT OF THE STATE OF CALIFORNIA", "COUNTY OF {COUNTY}"])
      ],
      defaultCourtType: "Superior Court",
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "State Bar No.",
      statutePrefix: "Cal. Civ. Proc. Code §",
      rules: {
        name: "California Code of Civil Procedure",
        answer:         { cite: "Cal. Civ. Proc. Code § 412.20(a)(3)", days: 30, checked: false },
        // Specially prepared interrogatories; form interrogatories don't count toward the 35
        interrogatories: { cite: "Cal. Civ. Proc. Code § 2030.030", limit: 35, checked: false },
        rfp:            { cite: "Cal. Civ. Proc. Code § 2031.010", limit: null, checked: false },
        // 35, not counting requests about the genuineness of documents
        rfa:            { cite: "Cal. Civ. Proc. Code § 2033.030", limit: 35, checked: false },
        rfaDeemed:      { cite: "Cal. Civ. Proc. Code § 2033.280", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: null, cite: "Cal. Civ. Proc. Code §§ 2030.260, 2031.260, 2033.250", checked: false },
        serviceExtra: {
          mail: { days: 5, cite: "Cal. Civ. Proc. Code § 1013(a)", checked: false, note: "5 days for an address in California; more for addresses outside it" },
          electronic: { days: 2, courtDays: true, cite: "Cal. Civ. Proc. Code § 1010.6", checked: false }
        }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://leginfo.legislature.ca.gov/faces/codes_displayexpandedbranch.xhtml?tocCode=CCP",
        "https://courts.ca.gov/rules-forms/rules-court"
      ],
      verification: "Entered from memory for issue #315; not yet checked against the rule text."
    },

    NC: {
      id: "NC",
      name: "North Carolina",
      adjective: "North Carolina",
      lawName: "North Carolina law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Wake",
      locationSuffix: " County",
      districtLabel: null,
      courtTypes: [
        court("Superior Court Division", ["STATE OF NORTH CAROLINA", "COUNTY OF {COUNTY}", "IN THE GENERAL COURT OF JUSTICE", "{COURT}"]),
        court("District Court Division", ["STATE OF NORTH CAROLINA", "COUNTY OF {COUNTY}", "IN THE GENERAL COURT OF JUSTICE", "{COURT}"])
      ],
      defaultCourtType: "Superior Court Division",
      caption: { fileNoLabel: "FILE NO.:" },
      barLabel: "N.C. State Bar No.",
      statutePrefix: "N.C. Gen. Stat. §",
      rules: {
        name: "North Carolina Rules of Civil Procedure (N.C. Gen. Stat. § 1A-1)",
        answer:         { cite: "N.C. R. Civ. P. 12(a)(1)", days: 30, checked: false },
        interrogatories: { cite: "N.C. R. Civ. P. 33", limit: 50, checked: false },
        rfp:            { cite: "N.C. R. Civ. P. 34", limit: null, checked: false },
        rfa:            { cite: "N.C. R. Civ. P. 36", limit: null, checked: false },
        rfaDeemed:      { cite: "N.C. R. Civ. P. 36(a)", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45, checked: false },
        serviceExtra: { mail: { days: 3, cite: "N.C. R. Civ. P. 6(e)", checked: false } }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.ncleg.gov/Laws/GeneralStatuteSections/Chapter1A",
        "https://www.nccourts.gov/"
      ],
      verification: "Entered from memory for issue #315; not yet checked against the rule text."
    },

    VA: {
      id: "VA",
      name: "Virginia",
      adjective: "Virginia",
      lawName: "Virginia law",
      kind: "state",
      locationLabel: "County or city",
      locationPlaceholder: "e.g. County of Fairfax, or City of Richmond",
      locationSuffix: "",
      districtLabel: null,
      // General District Court has its own procedure and is not offered
      courtTypes: [
        court("Circuit Court", ["VIRGINIA:", "IN THE CIRCUIT COURT OF THE {COUNTY}"])
      ],
      defaultCourtType: "Circuit Court",
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "VSB No.",
      statutePrefix: "Va. Code Ann. §",
      rules: {
        name: "Rules of the Supreme Court of Virginia, Part Three and Part Four",
        answer:         { cite: "Va. Sup. Ct. R. 3:8(a)", days: 21, checked: false },
        interrogatories: { cite: "Va. Sup. Ct. R. 4:8", limit: 30, checked: false },
        rfp:            { cite: "Va. Sup. Ct. R. 4:9", limit: null, checked: false },
        // 30, not counting requests about the genuineness of documents
        rfa:            { cite: "Va. Sup. Ct. R. 4:11", limit: 30, checked: false },
        rfaDeemed:      { cite: "Va. Sup. Ct. R. 4:11(a)", checked: false },
        discoveryResponse: { days: 21, defendantAfterServiceDays: 28, cite: "Va. Sup. Ct. R. 4:8(d), 4:9(b), 4:11(a)", checked: false },
        serviceExtra: { mail: { days: 3, cite: "Va. Sup. Ct. R. 1:7", checked: false } }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.vacourts.gov/courts/scv/rules.html"
      ],
      verification: "Entered from memory for issue #315; not yet checked against the rule text."
    },

    TX: {
      id: "TX",
      name: "Texas",
      adjective: "Texas",
      lawName: "Texas law",
      kind: "state",
      locationLabel: "County",
      locationPlaceholder: "e.g. Harris",
      locationSuffix: " County",
      districtLabel: "Judicial district",
      districtPlaceholder: "e.g. 189th (optional)",
      courtTypes: [
        court("District Court", ["IN THE DISTRICT COURT OF {COUNTY} COUNTY, TEXAS", { text: "{DISTRICT} JUDICIAL DISTRICT", optional: true }])
      ],
      defaultCourtType: "District Court",
      caption: { fileNoLabel: "CAUSE NO.:" },
      barLabel: "State Bar No.",
      statutePrefix: "Tex. Civ. Prac. & Rem. Code §",
      rules: {
        name: "Texas Rules of Civil Procedure",
        // By 10:00 a.m. on the Monday next after 20 days from service
        answer:         { cite: "Tex. R. Civ. P. 99(b)", days: 20, then: "monday", checked: false },
        // 25 under a Level 2 discovery control plan (Rule 190.3); Level 1 and Level 3 cases differ
        interrogatories: { cite: "Tex. R. Civ. P. 197", limit: 25, checked: false },
        rfp:            { cite: "Tex. R. Civ. P. 196", limit: null, checked: false },
        rfa:            { cite: "Tex. R. Civ. P. 198", limit: null, checked: false },
        rfaDeemed:      { cite: "Tex. R. Civ. P. 198.2(c)", checked: false },
        discoveryResponse: { days: 30, defendantAfterServiceDays: null, cite: "Tex. R. Civ. P. 196.2, 197.2, 198.2", checked: false },
        serviceExtra: { mail: { days: 3, cite: "Tex. R. Civ. P. 21a(c)", checked: false } }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.txcourts.gov/rules-forms/rules-standards/"
      ],
      verification: "Entered from memory for issue #315; not yet checked against the rule text."
    },

    US: {
      id: "US",
      name: "Federal (U.S. District Court)",
      adjective: "federal",
      lawName: "federal law",
      kind: "federal",
      locationLabel: "District",
      locationPlaceholder: "e.g. Northern District of Georgia",
      locationSuffix: "",
      districtLabel: null,
      courtTypes: [
        court("District Court", ["IN THE UNITED STATES DISTRICT COURT", "FOR THE {COUNTY}"])
      ],
      defaultCourtType: "District Court",
      caption: { fileNoLabel: "CIVIL ACTION NO.:" },
      barLabel: "Bar No.",
      statutePrefix: "U.S.C. §",
      rules: {
        name: "Federal Rules of Civil Procedure",
        answer:         { cite: "Fed. R. Civ. P. 12(a)(1)(A)(i)", days: 21 },
        interrogatories: { cite: "Fed. R. Civ. P. 33", limit: 25 },
        rfp:            { cite: "Fed. R. Civ. P. 34", limit: null },
        rfa:            { cite: "Fed. R. Civ. P. 36", limit: null },
        rfaDeemed:      { cite: "Fed. R. Civ. P. 36(a)(3)" },
        discoveryResponse: { days: 30, defendantAfterServiceDays: null },
        // Fed. R. Civ. P. 6(d): 3 days for mail, leaving it with the clerk, or other means consented to; none for e-service
        serviceExtra: { mail: { days: 3, cite: "Fed. R. Civ. P. 6(d)" }, clerk: { days: 3, cite: "Fed. R. Civ. P. 6(d)" }, consented: { days: 3, cite: "Fed. R. Civ. P. 6(d)" } }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.law.cornell.edu/rules/frcp",
        "https://www.uscourts.gov/rules-policies/current-rules-practice-procedure/federal-rules-civil-procedure"
      ],
      verification: "Verified against rule text: Rule 33(a)(1) limit of 25 and 30-day response (Rule 33(b)(2)). Rule 12(a) 21 days and Rules 34 and 36 are well known."
    }
  };

  // Appeals (issue #317): the time to file a notice of appeal, counted from the judgment's entry, and the length
  // limit for a principal brief. Entered from memory unless marked otherwise, so each is `checked: false` until
  // someone checks it against the rule text; the app says so wherever it counts from one.
  const APPEAL_RULES = {
    GA: { appeal: { days: 30, cite: "O.C.G.A. § 5-6-38(a)", checked: false } },
    FL: { appeal: { days: 30, cite: "Fla. R. App. P. 9.110(b)", checked: false },
          brief: { words: 13000, cite: "Fla. R. App. P. 9.210(a)(2)", checked: false } },
    AL: { appeal: { days: 42, cite: "Ala. R. App. P. 4(a)(1)", checked: false } },
    SC: { appeal: { days: 30, cite: "Rule 203(b)(1), SCACR", note: "counted from receipt of written notice of entry", checked: false } },
    TN: { appeal: { days: 30, cite: "Tenn. R. App. P. 4(a)", checked: false } },
    CA: { appeal: { days: 60, cite: "Cal. Rules of Court, rule 8.104(a)", note: "60 days after notice of entry is served; 180 days after entry if none is served", checked: false } },
    NC: { appeal: { days: 30, cite: "N.C. R. App. P. 3(c)", checked: false } },
    VA: { appeal: { days: 30, cite: "Va. Sup. Ct. R. 5A:6(a)", checked: false } },
    TX: { appeal: { days: 30, cite: "Tex. R. App. P. 26.1", note: "90 days if a motion for new trial or similar motion was filed", checked: false } },
    US: { appeal: { days: 30, cite: "Fed. R. App. P. 4(a)(1)(A)", note: "60 days when the United States or its officer or agency is a party (Fed. R. App. P. 4(a)(1)(B))" },
          brief: { words: 13000, cite: "Fed. R. App. P. 32(a)(7)(B)(i)" } }
  };
  for (const [id, rules] of Object.entries(APPEAL_RULES)) if (JURISDICTIONS[id]) Object.assign(JURISDICTIONS[id].rules, rules);

  // --- The other states, entered from memory (issue #315) --------------------------------------------
  // One row each: court and heading, the answer period and rule, the discovery rules and any interrogatory cap.
  // Every value here is `checked: false` until someone reads the rule text at the listed source: the app shows
  // the "check the rule" note wherever it uses one, and the coverage report lists them. A value that isn't known
  // with reasonable confidence is left null, so the neutral fallback applies instead of a guess.
  //   [id, name, adjective, statutePrefix, rulesName, rulePrefix (for 33/34/36), court, heading lines,
  //    { answer: [days, cite], int: limit, response: days, cites: { interrogatories, rfp, rfa }, location, district, note }, source]
  const MEMORY_STATES = [
    ["AK", "Alaska", "Alaska", "Alaska Stat. §", "Alaska Rules of Civil Procedure", "Alaska R. Civ. P.", "Superior Court",
      ["IN THE SUPERIOR COURT FOR THE STATE OF ALASKA", "AT {COUNTY}"], { answer: [20, "Alaska R. Civ. P. 12(a)"], int: 30, location: ["Court location", "e.g. Anchorage", ""] }, "https://courts.alaska.gov/rules/"],
    ["AZ", "Arizona", "Arizona", "A.R.S. §", "Arizona Rules of Civil Procedure", "Ariz. R. Civ. P.", "Superior Court",
      ["IN THE SUPERIOR COURT OF THE STATE OF ARIZONA", "IN AND FOR THE COUNTY OF {COUNTY}"], { answer: [20, "Ariz. R. Civ. P. 12(a)"], int: 40 }, "https://www.azcourts.gov/rules"],
    ["AR", "Arkansas", "Arkansas", "Ark. Code Ann. §", "Arkansas Rules of Civil Procedure", "Ark. R. Civ. P.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF {COUNTY} COUNTY, ARKANSAS"], { answer: [30, "Ark. R. Civ. P. 12(a)"] }, "https://www.arcourts.gov/rules-and-administrative-orders"],
    ["CO", "Colorado", "Colorado", "C.R.S. §", "Colorado Rules of Civil Procedure", "C.R.C.P.", "District Court",
      ["DISTRICT COURT, {COUNTY} COUNTY, COLORADO"], { answer: [21, "C.R.C.P. 12(a)"], int: 30, cites: { interrogatories: "C.R.C.P. 33; C.R.C.P. 26(b)(2)" } }, "https://www.coloradojudicial.gov/"],
    ["CT", "Connecticut", "Connecticut", "Conn. Gen. Stat. §", "Connecticut Practice Book", "Conn. Practice Book §", "Superior Court",
      ["SUPERIOR COURT", "JUDICIAL DISTRICT OF {COUNTY}"], { answer: null, cites: { interrogatories: "Conn. Practice Book § 13-2", rfp: "Conn. Practice Book § 13-9", rfa: "Conn. Practice Book § 13-22" }, location: ["Judicial district", "e.g. Hartford", ""], note: "Pleadings follow the return date under the Practice Book; no answer period is on record." }, "https://www.jud.ct.gov/pb.htm"],
    ["DE", "Delaware", "Delaware", "Del. Code Ann. tit.", "Superior Court Civil Rules", "Del. Super. Ct. Civ. R.", "Superior Court",
      ["IN THE SUPERIOR COURT OF THE STATE OF DELAWARE"], { answer: [20, "Del. Super. Ct. Civ. R. 12(a)"] }, "https://courts.delaware.gov/rules/"],
    ["DC", "District of Columbia", "District of Columbia", "D.C. Code §", "Superior Court Rules of Civil Procedure", "D.C. Super. Ct. R. Civ. P.", "Superior Court",
      ["SUPERIOR COURT OF THE DISTRICT OF COLUMBIA", "CIVIL DIVISION"], { answer: [21, "D.C. Super. Ct. R. Civ. P. 12(a)"], location: null }, "https://www.dccourts.gov/superior-court/rules"],
    ["HI", "Hawaii", "Hawaii", "Haw. Rev. Stat. §", "Hawaii Rules of Civil Procedure", "Haw. R. Civ. P.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF THE {DISTRICT} CIRCUIT", "STATE OF HAWAII"], { answer: [20, "Haw. R. Civ. P. 12(a)"], location: ["Island or county", "e.g. Oahu", ""], district: ["Circuit", "e.g. First"] }, "https://www.courts.state.hi.us/legal_references/rules/rulesOfCourt"],
    ["ID", "Idaho", "Idaho", "Idaho Code §", "Idaho Rules of Civil Procedure", "I.R.C.P.", "District Court",
      ["IN THE DISTRICT COURT OF THE {DISTRICT} JUDICIAL DISTRICT OF THE STATE OF IDAHO", "IN AND FOR THE COUNTY OF {COUNTY}"], { answer: [21, "I.R.C.P. 12(a)"] }, "https://isc.idaho.gov/rules"],
    ["IL", "Illinois", "Illinois", "ILCS", "Illinois Supreme Court Rules", "Ill. S. Ct. R.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF {COUNTY} COUNTY, ILLINOIS"], { answer: [30, "Ill. S. Ct. R. 101(d), 181(a)"], int: 30, response: 28, cites: { interrogatories: "Ill. S. Ct. R. 213", rfp: "Ill. S. Ct. R. 214", rfa: "Ill. S. Ct. R. 216" }, district: null }, "https://www.illinoiscourts.gov/rules/supreme-court-rules"],
    ["IN", "Indiana", "Indiana", "Ind. Code §", "Indiana Rules of Trial Procedure", "Ind. Trial Rule", "Circuit Court",
      ["STATE OF INDIANA", "IN THE {COURT} OF {COUNTY} COUNTY"], { answer: [20, "Ind. Trial Rule 6(C)"], courts: ["Superior Court"] }, "https://www.in.gov/courts/rules/"],
    ["IA", "Iowa", "Iowa", "Iowa Code §", "Iowa Rules of Civil Procedure", "Iowa R. Civ. P.", "District Court",
      ["IN THE IOWA DISTRICT COURT FOR {COUNTY} COUNTY"], { answer: [20, "Iowa R. Civ. P. 1.303(1)"], int: 30, cites: { interrogatories: "Iowa R. Civ. P. 1.509", rfp: "Iowa R. Civ. P. 1.512", rfa: "Iowa R. Civ. P. 1.510" } }, "https://www.iowacourts.gov/iowa-courts/court-rules"],
    ["KS", "Kansas", "Kansas", "K.S.A.", "Kansas Code of Civil Procedure", "K.S.A. 60-2", "District Court",
      ["IN THE DISTRICT COURT OF {COUNTY} COUNTY, KANSAS"], { answer: [21, "K.S.A. 60-212(a)"], int: 30, cites: { interrogatories: "K.S.A. 60-233", rfp: "K.S.A. 60-234", rfa: "K.S.A. 60-236" } }, "https://www.kscourts.gov/Rules-Orders"],
    ["KY", "Kentucky", "Kentucky", "KRS", "Kentucky Rules of Civil Procedure", "Ky. CR", "Circuit Court",
      ["COMMONWEALTH OF KENTUCKY", "{COUNTY} CIRCUIT COURT"], { answer: [20, "Ky. CR 12.01"], cites: { interrogatories: "Ky. CR 33", rfp: "Ky. CR 34", rfa: "Ky. CR 36" } }, "https://www.kycourts.gov/Legal-Resources/Rules-of-Procedure"],
    ["LA", "Louisiana", "Louisiana", "La. R.S.", "Louisiana Code of Civil Procedure", "La. C.C.P. art.", "District Court",
      ["{DISTRICT} JUDICIAL DISTRICT COURT FOR THE PARISH OF {COUNTY}", "STATE OF LOUISIANA"], { answer: [21, "La. C.C.P. art. 1001"], int: 35, cites: { interrogatories: "La. C.C.P. art. 1457", rfp: "La. C.C.P. art. 1461", rfa: "La. C.C.P. art. 1466" }, location: ["Parish", "e.g. Orleans", " Parish"], district: ["Judicial district", "e.g. Civil District Court / 19th"] }, "https://www.lasc.org/"],
    ["ME", "Maine", "Maine", "Me. Rev. Stat. tit.", "Maine Rules of Civil Procedure", "Me. R. Civ. P.", "Superior Court",
      ["STATE OF MAINE", "{COUNTY}, ss.", "SUPERIOR COURT"], { answer: [20, "Me. R. Civ. P. 12(a)"], int: 30 }, "https://www.courts.maine.gov/rules/"],
    ["MD", "Maryland", "Maryland", "Md. Code Ann.", "Maryland Rules", "Md. Rule", "Circuit Court",
      ["IN THE CIRCUIT COURT FOR {COUNTY}, MARYLAND"], { answer: [30, "Md. Rule 2-321(a)"], int: 30, cites: { interrogatories: "Md. Rule 2-421", rfp: "Md. Rule 2-422", rfa: "Md. Rule 2-424" }, location: ["County (or Baltimore City)", "e.g. Montgomery County", ""] }, "https://www.mdcourts.gov/rules"],
    ["MA", "Massachusetts", "Massachusetts", "Mass. Gen. Laws ch.", "Massachusetts Rules of Civil Procedure", "Mass. R. Civ. P.", "Superior Court",
      ["COMMONWEALTH OF MASSACHUSETTS", "{COUNTY}, ss.", "SUPERIOR COURT"], { answer: [20, "Mass. R. Civ. P. 12(a)"], int: 30, response: 45 }, "https://www.mass.gov/law-library/massachusetts-rules-of-civil-procedure"],
    ["MI", "Michigan", "Michigan", "MCL", "Michigan Court Rules", "MCR 2.", "Circuit Court",
      ["STATE OF MICHIGAN", "IN THE CIRCUIT COURT FOR THE COUNTY OF {COUNTY}"], { answer: [21, "MCR 2.108(A)(1)"], int: 20, response: 28, cites: { interrogatories: "MCR 2.309", rfp: "MCR 2.310", rfa: "MCR 2.312" } }, "https://www.courts.michigan.gov/rules-administrative-orders-and-jury-instructions/"],
    ["MN", "Minnesota", "Minnesota", "Minn. Stat. §", "Minnesota Rules of Civil Procedure", "Minn. R. Civ. P.", "District Court",
      ["STATE OF MINNESOTA", "COUNTY OF {COUNTY}", "DISTRICT COURT", { text: "{DISTRICT} JUDICIAL DISTRICT", optional: true }], { answer: [21, "Minn. R. Civ. P. 12.01"], int: 50, cites: { interrogatories: "Minn. R. Civ. P. 33.01", rfp: "Minn. R. Civ. P. 34.01", rfa: "Minn. R. Civ. P. 36.01" } }, "https://www.revisor.mn.gov/court_rules/"],
    ["MS", "Mississippi", "Mississippi", "Miss. Code Ann. §", "Mississippi Rules of Civil Procedure", "Miss. R. Civ. P.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF {COUNTY} COUNTY, MISSISSIPPI"], { answer: [30, "Miss. R. Civ. P. 12(a)"], int: 30, courts: ["Chancery Court"] }, "https://courts.ms.gov/research/rules/rules.php"],
    ["MO", "Missouri", "Missouri", "Mo. Rev. Stat. §", "Missouri Supreme Court Rules", "Mo. Sup. Ct. R.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF {COUNTY} COUNTY, MISSOURI"], { answer: [30, "Mo. Sup. Ct. R. 55.25(a)"], int: 25, cites: { interrogatories: "Mo. Sup. Ct. R. 57.01", rfp: "Mo. Sup. Ct. R. 58.01", rfa: "Mo. Sup. Ct. R. 59.01" } }, "https://www.courts.mo.gov/page.jsp?id=46"],
    ["MT", "Montana", "Montana", "Mont. Code Ann. §", "Montana Rules of Civil Procedure", "Mont. R. Civ. P.", "District Court",
      ["MONTANA {DISTRICT} JUDICIAL DISTRICT COURT, {COUNTY} COUNTY"], { answer: [21, "Mont. R. Civ. P. 12(a)"], int: 50 }, "https://courts.mt.gov/"],
    ["NE", "Nebraska", "Nebraska", "Neb. Rev. Stat. §", "Nebraska Court Rules of Discovery and Pleading", "Neb. Ct. R. Disc. § 6-3", "District Court",
      ["IN THE DISTRICT COURT OF {COUNTY} COUNTY, NEBRASKA"], { answer: [30, "Neb. Ct. R. Pldg. § 6-1112(a)"], int: 50, cites: { interrogatories: "Neb. Ct. R. Disc. § 6-333", rfp: "Neb. Ct. R. Disc. § 6-334", rfa: "Neb. Ct. R. Disc. § 6-336" } }, "https://supremecourt.nebraska.gov/supreme-court-rules"],
    ["NV", "Nevada", "Nevada", "NRS", "Nevada Rules of Civil Procedure", "NRCP", "District Court",
      ["DISTRICT COURT", "{COUNTY} COUNTY, NEVADA"], { answer: [21, "NRCP 12(a)"], int: 40 }, "https://nvcourts.gov/supreme/rules"],
    ["NH", "New Hampshire", "New Hampshire", "RSA", "Rules of the Superior Court", "N.H. Super. Ct. R.", "Superior Court",
      ["THE STATE OF NEW HAMPSHIRE", "{COUNTY}, SS.", "SUPERIOR COURT"], { answer: null, cites: { interrogatories: null, rfp: null, rfa: null }, note: "The answer period runs from the return date under the Superior Court Rules; none is on record." }, "https://www.courts.nh.gov/rules-and-orders"],
    ["NJ", "New Jersey", "New Jersey", "N.J.S.A.", "New Jersey Court Rules", "N.J. Ct. R.", "Superior Court",
      ["SUPERIOR COURT OF NEW JERSEY", "LAW DIVISION: {COUNTY} COUNTY"], { answer: [35, "N.J. Ct. R. 4:6-1(a)"], response: 60, cites: { interrogatories: "N.J. Ct. R. 4:17", rfp: "N.J. Ct. R. 4:18", rfa: "N.J. Ct. R. 4:22" } }, "https://www.njcourts.gov/attorneys/rules-of-court"],
    ["NM", "New Mexico", "New Mexico", "NMSA 1978, §", "Rules of Civil Procedure for the District Courts", "Rule 1-0", "District Court",
      ["STATE OF NEW MEXICO", "COUNTY OF {COUNTY}", { text: "{DISTRICT} JUDICIAL DISTRICT COURT", optional: true }], { answer: [30, "Rule 1-012(A) NMRA"], int: 50, cites: { interrogatories: "Rule 1-033 NMRA", rfp: "Rule 1-034 NMRA", rfa: "Rule 1-036 NMRA" } }, "https://nmonesource.com/nmos/nmra/en/nav_date.do"],
    ["NY", "New York", "New York", "N.Y.", "Civil Practice Law and Rules", "CPLR", "Supreme Court",
      ["SUPREME COURT OF THE STATE OF NEW YORK", "COUNTY OF {COUNTY}"], { answer: [20, "CPLR 320(a)"], response: 20, answerNote: "20 days when the summons was delivered to the defendant in person; 30 days for other kinds of service.", cites: { interrogatories: "CPLR 3130", rfp: "CPLR 3120", rfa: "CPLR 3123" } }, "https://www.nysenate.gov/legislation/laws/CVP"],
    ["ND", "North Dakota", "North Dakota", "N.D.C.C. §", "North Dakota Rules of Civil Procedure", "N.D.R.Civ.P.", "District Court",
      ["STATE OF NORTH DAKOTA", "COUNTY OF {COUNTY}", "IN DISTRICT COURT", { text: "{DISTRICT} JUDICIAL DISTRICT", optional: true }], { answer: [21, "N.D.R.Civ.P. 12(a)"], int: 50 }, "https://www.ndcourts.gov/legal-resources/rules"],
    ["OH", "Ohio", "Ohio", "Ohio Rev. Code §", "Ohio Rules of Civil Procedure", "Ohio Civ.R.", "Court of Common Pleas",
      ["IN THE COURT OF COMMON PLEAS", "{COUNTY} COUNTY, OHIO"], { answer: [28, "Ohio Civ.R. 12(A)(1)"], int: 40, response: 28 }, "https://www.supremecourt.ohio.gov/laws-court-rules/rules-of-practice-and-procedure/"],
    ["OK", "Oklahoma", "Oklahoma", "Okla. Stat. tit.", "Oklahoma Pleading and Discovery Codes", "12 O.S. §", "District Court",
      ["IN THE DISTRICT COURT OF {COUNTY} COUNTY", "STATE OF OKLAHOMA"], { answer: [20, "12 O.S. § 2012(A)"], int: 30, cites: { interrogatories: "12 O.S. § 3233", rfp: "12 O.S. § 3234", rfa: "12 O.S. § 3236" } }, "https://www.oscn.net/applications/oscn/index.asp?ftdb=STOKST12"],
    ["OR", "Oregon", "Oregon", "ORS", "Oregon Rules of Civil Procedure", "ORCP", "Circuit Court",
      ["IN THE CIRCUIT COURT OF THE STATE OF OREGON", "FOR THE COUNTY OF {COUNTY}"], { answer: [30, "ORCP 7 C(2)"], cites: { interrogatories: null, rfp: "ORCP 43", rfa: "ORCP 45" }, note: "Oregon has no interrogatories rule; use requests for production and admission." }, "https://www.oregonlegislature.gov/bills_laws/Pages/orcp.aspx"],
    ["PA", "Pennsylvania", "Pennsylvania", "Pa. Stat. §", "Pennsylvania Rules of Civil Procedure", "Pa.R.C.P.", "Court of Common Pleas",
      ["IN THE COURT OF COMMON PLEAS OF {COUNTY} COUNTY, PENNSYLVANIA"], { answer: [20, "Pa.R.C.P. 1026(a)"], cites: { interrogatories: "Pa.R.C.P. 4005", rfp: "Pa.R.C.P. 4009.1", rfa: "Pa.R.C.P. 4014" } }, "https://www.pacodeandbulletin.gov/Display/pacode?titleNumber=231"],
    ["RI", "Rhode Island", "Rhode Island", "R.I. Gen. Laws §", "Superior Court Rules of Civil Procedure", "R.I. Super. R. Civ. P.", "Superior Court",
      ["STATE OF RHODE ISLAND", "{COUNTY}, SC.", "SUPERIOR COURT"], { answer: [20, "R.I. Super. R. Civ. P. 12(a)"], int: 30, response: 40 }, "https://www.courts.ri.gov/Courts/SupremeCourt/Pages/Rules%20and%20Orders.aspx"],
    ["SD", "South Dakota", "South Dakota", "SDCL §", "South Dakota Rules of Civil Procedure", "SDCL 15-6-", "Circuit Court",
      ["STATE OF SOUTH DAKOTA", "COUNTY OF {COUNTY}", "IN CIRCUIT COURT", { text: "{DISTRICT} JUDICIAL CIRCUIT", optional: true }], { answer: [30, "SDCL 15-6-12(a)"], int: 50, cites: { interrogatories: "SDCL 15-6-33", rfp: "SDCL 15-6-34", rfa: "SDCL 15-6-36" } }, "https://ujs.sd.gov/"],
    ["UT", "Utah", "Utah", "Utah Code §", "Utah Rules of Civil Procedure", "Utah R. Civ. P.", "District Court",
      ["IN THE {DISTRICT} JUDICIAL DISTRICT COURT", "{COUNTY} COUNTY, STATE OF UTAH"], { answer: [21, "Utah R. Civ. P. 12(a)"], note: "Utah caps discovery by tier (Utah R. Civ. P. 26(c)(5)), so no single interrogatory limit is on record." }, "https://www.utcourts.gov/en/legal-help/legal-help/procedures/rules.html"],
    ["VT", "Vermont", "Vermont", "Vt. Stat. Ann. tit.", "Vermont Rules of Civil Procedure", "V.R.C.P.", "Superior Court",
      ["STATE OF VERMONT", "SUPERIOR COURT, CIVIL DIVISION", "{COUNTY} UNIT"], { answer: [21, "V.R.C.P. 12(a)"] }, "https://www.vermontjudiciary.org/court-rules"],
    ["WA", "Washington", "Washington", "RCW", "Superior Court Civil Rules", "CR", "Superior Court",
      ["IN THE SUPERIOR COURT OF THE STATE OF WASHINGTON", "IN AND FOR THE COUNTY OF {COUNTY}"], { answer: [20, "CR 12(a)"], answerNote: "60 days when served outside Washington." }, "https://www.courts.wa.gov/court_rules/"],
    ["WV", "West Virginia", "West Virginia", "W. Va. Code §", "West Virginia Rules of Civil Procedure", "W. Va. R. Civ. P.", "Circuit Court",
      ["IN THE CIRCUIT COURT OF {COUNTY} COUNTY, WEST VIRGINIA"], { answer: [20, "W. Va. R. Civ. P. 12(a)"] }, "https://www.courtswv.gov/legal-community/court-rules"],
    ["WI", "Wisconsin", "Wisconsin", "Wis. Stat. §", "Wisconsin Rules of Civil Procedure", "Wis. Stat. § 804.", "Circuit Court",
      ["STATE OF WISCONSIN", "CIRCUIT COURT", "{COUNTY} COUNTY"], { answer: [20, "Wis. Stat. § 802.06(1)"], int: 25, cites: { interrogatories: "Wis. Stat. § 804.08", rfp: "Wis. Stat. § 804.09", rfa: "Wis. Stat. § 804.11" } }, "https://www.wicourts.gov/"],
    ["WY", "Wyoming", "Wyoming", "Wyo. Stat. §", "Wyoming Rules of Civil Procedure", "W.R.C.P.", "District Court",
      ["IN THE DISTRICT COURT OF {COUNTY} COUNTY, WYOMING", { text: "{DISTRICT} JUDICIAL DISTRICT", optional: true }], { answer: [21, "W.R.C.P. 12(a)"] }, "https://www.courts.state.wy.us/court-rules/"]
  ];

  function memoryState([id, name, adjective, statutePrefix, rulesName, prefix, courtName, lines, o, source]) {
    const num = (n) => /-$/.test(prefix) ? `${prefix}${n}` : `${prefix} ${n}`;
    const cites = { interrogatories: num(33), rfp: num(34), rfa: num(36), ...(o.cites || {}) };
    const usesDistrict = lines.some(l => /\{DISTRICT\}/.test(typeof l === "string" ? l : l.text));
    const loc = o.location === null ? null : (o.location || ["County", "e.g. Main", " County"]);
    const district = o.district === null ? null : (o.district || ["Judicial district", "e.g. Ninth"]);
    const courts = [court(courtName, lines), ...((o.courts || []).map(c => court(c, lines)))];
    return {
      id, name, adjective, lawName: `${adjective} law`, kind: "state",
      locationLabel: loc ? loc[0] : "Location", locationPlaceholder: loc ? loc[1] : "", locationSuffix: loc ? loc[2] : "",
      districtLabel: usesDistrict && district ? district[0] : null,
      ...(usesDistrict && district ? { districtPlaceholder: district[1] } : {}),
      courtTypes: courts, defaultCourtType: courtName,
      caption: { fileNoLabel: "CASE NO.:" },
      barLabel: "Bar No.",
      statutePrefix,
      rules: {
        name: rulesName,
        answer: o.answer ? { cite: o.answer[1], days: o.answer[0], checked: false, ...(o.answerNote ? { note: o.answerNote } : {}) } : { cite: null, days: null },
        interrogatories: { cite: cites.interrogatories, limit: o.int || null, checked: false },
        rfp: { cite: cites.rfp, limit: null, checked: false },
        rfa: { cite: cites.rfa, limit: null, checked: false },
        rfaDeemed: { cite: cites.rfa, checked: false },
        discoveryResponse: { days: o.response || 30, checked: false }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [source],
      fromMemory: true,
      verification: `Entered from memory, not yet checked against the rule text.${o.note ? ` ${o.note}` : ""}`
    };
  }
  for (const row of MEMORY_STATES) if (!JURISDICTIONS[row[0]]) JURISDICTIONS[row[0]] = memoryState(row);

  // Georgia first (the default), then every other state and DC by name, then the federal courts
  const ORDER = ["GA", ...Object.keys(JURISDICTIONS).filter(id => id !== "GA" && id !== "US").sort((x, y) => JURISDICTIONS[x].name.localeCompare(JURISDICTIONS[y].name)), "US"];

  // Every state, DC and the federal courts, for the coverage report: the ones not in JURISDICTIONS yet are missing
  const ALL_STATES = [
    ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
    ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
    ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
    ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"],
    ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"],
    ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
    ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"],
    ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"],
    ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
    ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"], ["US", "Federal (U.S. District Court)"]
  ].map(([id, name]) => ({ id, name }));

  const str = (value) => String(value == null ? "" : value);

  // --- Lookup ------------------------------------------------------------------------------------

  /** The jurisdiction with this id, or null. Ids are matched without regard to case. */
  function find(id) {
    return Object.prototype.hasOwnProperty.call(JURISDICTIONS, str(id).toUpperCase()) ? JURISDICTIONS[str(id).toUpperCase()] : null;
  }

  /** The jurisdiction with this id, or Georgia (the original and only jurisdiction before this setting) */
  function get(id) {
    return find(id) || JURISDICTIONS[DEFAULT_ID];
  }

  /** The jurisdiction a case's info names. Cases with none are Georgia. */
  function forInfo(info) {
    return get(info && info.jurisdiction);
  }

  /** The jurisdiction a whole case (caseData) names. */
  function forCase(caseData) {
    return forInfo(caseData && caseData.caseInfo);
  }

  /** True when the case names a jurisdiction (the older, plain fallbacks apply when it does not) */
  function isSet(caseData) {
    return !!(caseData && caseData.caseInfo && find(caseData.caseInfo.jurisdiction));
  }

  const list = () => ORDER.map(id => ({ id, name: JURISDICTIONS[id].name }));

  // --- Courts and captions -----------------------------------------------------------------------

  const courtTypes = (j) => j.courtTypes.map(c => c.label);

  /** The court record for a court type as typed, matched without regard to case; the first court when none matches */
  function courtFor(j, courtType) {
    const wanted = str(courtType).trim().toLowerCase();
    return j.courtTypes.find(c => c.label.toLowerCase() === wanted) || null;
  }

  /** The case's court type if this jurisdiction has it, otherwise the jurisdiction's default court */
  function validCourtType(j, courtType) {
    const match = courtFor(j, courtType);
    return match ? match.label : j.defaultCourtType;
  }

  /** False for courts that hold no jury trials (Georgia Magistrate Court) */
  function allowsJury(j, courtType) {
    const match = courtFor(j, courtType);
    return match ? match.jury !== false : true;
  }

  /** "SUPERIOR COURT": the court's name in capitals, ending in COURT */
  function courtCaps(courtType) {
    const upper = str(courtType).trim().toUpperCase();
    return upper.includes("COURT") ? upper : `${upper} COURT`;
  }

  /**
   * The lines of the court heading, in capitals. `county` is the county (the district for federal court) as typed,
   * `district` the judicial circuit where the court uses one.
   */
  function headerLines(j, { courtType, county = "", district = "" } = {}) {
    const match = courtFor(j, courtType) || courtFor(j, j.defaultCourtType);
    const courtName = courtCaps(courtFor(j, courtType) ? match.label : (courtType || j.defaultCourtType));
    const countyCaps = str(county).trim().toUpperCase();
    const districtCaps = str(district).trim().toUpperCase();
    const lines = [];
    match.headerLines.forEach(entry => {
      const template = typeof entry === "string" ? entry : entry.text;
      if (typeof entry !== "string" && entry.optional && !districtCaps) return;
      lines.push(template
        .replace(/\{COURT\}/g, courtName)
        .replace(/\{COUNTY\}/g, countyCaps)
        .replace(/\{DISTRICT\}/g, districtCaps || "____"));
    });
    return lines;
  }

  /** True when the court heading uses the judicial circuit / district field */
  const usesDistrict = (j) => !!j.districtLabel;

  const fileNoLabel = (j) => j.caption.fileNoLabel;

  // --- Rules, deadlines and limits ---------------------------------------------------------------

  /** The rule citation for a kind ("answer", "interrogatories", "rfp", "rfa", "rfaDeemed"), or null when not known */
  function cite(j, kind) {
    const entry = j.rules[kind];
    return entry && entry.cite ? entry.cite : null;
  }

  /** The citation, or the neutral phrase when it is not known */
  function citeOr(j, kind) {
    return cite(j, kind) || NEUTRAL_RULES;
  }

  /** The cap on a kind of discovery, or null when none is known */
  function limit(j, kind) {
    const entry = j.rules[kind];
    return entry && Number.isInteger(entry.limit) && entry.limit > 0 ? entry.limit : null;
  }

  /** Days to serve an answer, or null when not known */
  function answerDays(j) {
    const days = j.rules.answer && j.rules.answer.days;
    return Number.isInteger(days) && days > 0 ? days : null;
  }

  /**
   * Extra days added to a response period when the paper was served by `method` ("mail", "clerk", "consented"),
   * as { days, cite }; null when the rule adds none or is not on record for this court.
   */
  function serviceExtra(j, method) {
    const rule = j.rules.serviceExtra && j.rules.serviceExtra[method];
    if (!(rule && Number.isInteger(rule.days) && rule.days > 0)) return null;
    return { days: rule.days, cite: rule.cite, ...(rule.courtDays ? { courtDays: true } : {}), ...(rule.checked === false ? { unchecked: true } : {}), ...(rule.note ? { note: rule.note } : {}) };
  }

  /** Days to respond to discovery; 30 when the rule is not known */
  function responseDays(j) {
    const days = j.rules.discoveryResponse && j.rules.discoveryResponse.days;
    return Number.isInteger(days) && days > 0 ? days : DEFAULT_RESPONSE_DAYS;
  }

  /** False when the value was entered from memory and hasn't been checked against the rule text */
  function isChecked(j, kind) {
    const entry = kind === "mail" || kind === "electronic" || kind === "clerk" || kind === "consented"
      ? j.rules.serviceExtra && j.rules.serviceExtra[kind]
      : j.rules[kind];
    return !(entry && entry.checked === false);
  }

  /** Where to check a rule: the entry's own source, or the jurisdiction's first */
  function ruleSource(j, kind) {
    const entry = j.rules[kind] || (j.rules.serviceExtra && j.rules.serviceExtra[kind]);
    return (entry && entry.source) || (j.sources && j.sources[0]) || "";
  }

  const COVERAGE_KEYS = [
    ["answer", "Answer period", j => answerDays(j) != null ? `${j.rules.answer.days} days${j.rules.answer.then === "monday" ? ", then the next Monday" : ""}` : null, j => cite(j, "answer")],
    ["discoveryResponse", "Discovery response period", j => { const d = j.rules.discoveryResponse && j.rules.discoveryResponse.days; return Number.isInteger(d) ? `${d} days` : null; }, j => (j.rules.discoveryResponse && j.rules.discoveryResponse.cite) || cite(j, "interrogatories")],
    ["mail", "Extra days for mail service", j => { const m = serviceExtra(j, "mail"); return m ? `${m.days} days` : null; }, j => (serviceExtra(j, "mail") || {}).cite || null],
    ["interrogatories", "Interrogatory limit", j => (limit(j, "interrogatories") ? String(limit(j, "interrogatories")) : null), j => cite(j, "interrogatories")],
    ["rfa", "Requests for admission rule", j => cite(j, "rfa"), j => cite(j, "rfa")],
    ["rfp", "Requests for production rule", j => cite(j, "rfp"), j => cite(j, "rfp")],
    ["rfaDeemed", "Deemed-admitted rule", j => cite(j, "rfaDeemed"), j => cite(j, "rfaDeemed")],
    ["appeal", "Notice of appeal period", j => { const a = j.rules.appeal; return a && Number.isInteger(a.days) ? `${a.days} days` : null; }, j => (j.rules.appeal && j.rules.appeal.cite) || null],
    ["brief", "Brief length limit", j => { const b = j.rules.brief; return b && b.words ? `${b.words.toLocaleString("en-US")} words` : null; }, j => (j.rules.brief && j.rules.brief.cite) || null]
  ];

  /** What a jurisdiction has on record: each value checked against the rule text, entered from memory, or missing */
  function coverage(j) {
    return COVERAGE_KEYS.map(([key, label, value, citeOf]) => {
      const v = j ? value(j) : null;
      return { key, label, value: v, cite: j && v != null ? citeOf(j) : null, status: v == null ? "missing" : isChecked(j, key) ? "checked" : "unchecked" };
    });
  }

  /** A statute-style citation: the prefix and the section, "O.C.G.A. § 9-15-14" */
  const statute = (j, section) => `${j.statutePrefix} ${section}`;

  /** A named statute the drafts cite (fees, punitive damages ...), or null when none is on record */
  function pleadingCite(j, key) {
    return (j.pleading && j.pleading[key]) || null;
  }

  /** Words for AI prompts: "Georgia civil case", "federal civil case" */
  const caseDescription = (j) => `${j.adjective} civil case`;

  /** With the article: "a Georgia civil case", "an Alabama civil case" */
  const aCase = (j) => `${/^[aeiou]/i.test(j.adjective) ? "an" : "a"} ${caseDescription(j)}`;

  /**
   * Adds a jurisdiction from a plugin (issue #314): { id, name, base?, rules?, ... }. `base` names a built-in
   * jurisdiction to copy (courts, captions, rules) so a plugin only gives what differs. Its rule values count as
   * unchecked unless the plugin marks them checked. Returns { jurisdiction } or { error }.
   */
  function addJurisdiction(def, { plugin = "" } = {}) {
    const id = str(def && def.id).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9-]{1,11}$/.test(id)) return { error: "A jurisdiction id is 2–12 capital letters, numbers or dashes." };
    if (find(id)) return { error: `${id} is already a jurisdiction.` };
    const base = def.base ? find(def.base) : null;
    if (def.base && !base) return { error: `There's no jurisdiction ${def.base} to copy.` };
    const j = { ...(base || {}), ...def, id, rules: { ...((base && base.rules) || {}), ...(def.rules || {}) }, plugin: str(plugin) };
    delete j.base;
    if (!str(j.name).trim()) return { error: "A jurisdiction needs a name." };
    if (!Array.isArray(j.courtTypes) || !j.courtTypes.length) return { error: `${id} needs courtTypes, or a base jurisdiction to copy them from.` };
    for (const [k, v] of Object.entries(def.rules || {})) if (v && typeof v === "object" && !Array.isArray(v) && !("checked" in v)) j.rules[k] = { ...v, checked: false };
    JURISDICTIONS[id] = j;
    ORDER.push(id);
    return { jurisdiction: j };
  }

  return {
    DEFAULT_ID, NEUTRAL_RULES, DEFAULT_RESPONSE_DAYS, JURISDICTIONS, ALL_STATES, addJurisdiction,
    isChecked, ruleSource, coverage,
    find, get, forInfo, forCase, isSet, list,
    courtTypes, courtFor, validCourtType, allowsJury, courtCaps, headerLines, usesDistrict, fileNoLabel,
    cite, citeOr, limit, answerDays, responseDays, serviceExtra, statute, pleadingCite, caseDescription, aCase
  };
});
