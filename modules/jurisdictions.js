// The jurisdiction registry: everything in OpenCase that differs from one court system to another.
//
// A case stores only a jurisdiction id (caseInfo.jurisdiction, e.g. "GA"). Captions, court headers, document
// text, deadlines, discovery limits and AI prompts all look the rest up here, so adding a state is a data
// change in this file.
//
// ACCURACY RULE: a rule number, day count or limit is only filled in when it is known to be right. Anything
// not confirmed is null. Callers never guess for a null: they use a neutral placeholder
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
        serviceExtra: { mail: { days: 3, cite: "O.C.G.A. § 9-11-6(e)" } }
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
      verification: "Existing OpenCase behaviour, moved here unchanged."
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
        rfp:            { cite: "Fla. R. Civ. P. 1.350", limit: null },
        rfa:            { cite: "Fla. R. Civ. P. 1.370", limit: null },
        rfaDeemed:      { cite: "Fla. R. Civ. P. 1.370(a)" },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 },
        // Extra days when a paper is served by mail (Fla. R. Gen. Prac. & Jud. Admin. 2.514(b), from memory)
        serviceExtra: { mail: { days: 5, cite: "Fla. R. Gen. Prac. & Jud. Admin. 2.514(b)" } }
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
        answer:         { cite: "Ala. R. Civ. P. 12(a)", days: 30 },
        interrogatories: { cite: "Ala. R. Civ. P. 33", limit: 40 },   // 40 without leave of court
        rfp:            { cite: "Ala. R. Civ. P. 34", limit: null },
        rfa:            { cite: "Ala. R. Civ. P. 36", limit: null },
        rfaDeemed:      { cite: "Ala. R. Civ. P. 36(a)" },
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
        rfp:            { cite: "Rule 34, SCRCP", limit: null },
        rfa:            { cite: "Rule 36, SCRCP", limit: null },
        rfaDeemed:      { cite: "Rule 36(a), SCRCP" },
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
        rfp:            { cite: "Tenn. R. Civ. P. 34.02", limit: null },
        rfa:            { cite: "Tenn. R. Civ. P. 36.01", limit: null },
        rfaDeemed:      { cite: "Tenn. R. Civ. P. 36.01" },
        discoveryResponse: { days: 30, defendantAfterServiceDays: 45 }
      },
      pleading: { lawsuitFees: null, punitiveDamages: null, litigationExpenses: null, affirmativeDefenses: null },
      conferral: null,
      sources: [
        "https://www.tncourts.gov/rules/rules-civil-procedure"
      ],
      verification: "Verified against rule text: Rule 12.01 30 days; Rule 33.01 30 days, 45 for a defendant after service of the summons and complaint, and no numeric cap in the text. Rules 34.02 and 36.01, court names and caption wording are from memory. General Sessions Court is not offered."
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

  const ORDER = ["GA", "FL", "AL", "SC", "TN", "US"];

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
    return rule && Number.isInteger(rule.days) && rule.days > 0 ? { days: rule.days, cite: rule.cite } : null;
  }

  /** Days to respond to discovery; 30 when the rule is not known */
  function responseDays(j) {
    const days = j.rules.discoveryResponse && j.rules.discoveryResponse.days;
    return Number.isInteger(days) && days > 0 ? days : DEFAULT_RESPONSE_DAYS;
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

  return {
    DEFAULT_ID, NEUTRAL_RULES, DEFAULT_RESPONSE_DAYS, JURISDICTIONS,
    find, get, forInfo, forCase, isSet, list,
    courtTypes, courtFor, validCourtType, allowsJury, courtCaps, headerLines, usesDistrict, fileNoLabel,
    cite, citeOr, limit, answerDays, responseDays, serviceExtra, statute, pleadingCite, caseDescription, aCase
  };
});
