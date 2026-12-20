const test = require("node:test");
const assert = require("node:assert/strict");
const J = require("../modules/jurisdictions");
const DiscoveryAI = require("../modules/discovery-ai");
const ResponseAI = require("../modules/response-ai");
const DiscoveryResponse = require("../modules/discovery-response");
const DocInstructions = require("../modules/doc-instructions");
const DocIngest = require("../modules/doc-ingest");
const AnswerIngest = require("../modules/answer-ingest");
const ActionItems = require("../modules/get-action-items");

const IDS = J.list().map(j => j.id);

// --- The registry ---------------------------------------------------------------------------------

test("the registry lists Georgia first, every other state and DC by name, then federal court", () => {
  assert.equal(IDS.length, 52);
  assert.equal(IDS[0], "GA");
  assert.equal(IDS[IDS.length - 1], "US");
  const middle = IDS.slice(1, -1).map(id => J.get(id).name);
  assert.deepEqual(middle, [...middle].sort((a, b) => a.localeCompare(b)));
  for (const s of J.ALL_STATES) assert.ok(J.find(s.id), `${s.name} is in SuperSuit`);
  assert.equal(J.DEFAULT_ID, "GA");
});

test("every jurisdiction is well formed", () => {
  for (const id of IDS) {
    const j = J.get(id);
    assert.equal(j.id, id);
    for (const key of ["name", "adjective", "lawName", "locationLabel", "defaultCourtType", "barLabel", "statutePrefix"]) {
      assert.ok(typeof j[key] === "string" && j[key].length > 0, `${id}.${key}`);
    }
    assert.ok(j.courtTypes.length >= 1, `${id} has courts`);
    assert.ok(J.courtTypes(j).includes(j.defaultCourtType), `${id} default court is one of its courts`);
    assert.ok(j.caption.fileNoLabel.endsWith(":"), `${id} file number label`);
    assert.ok(Array.isArray(j.sources) && j.sources.length >= 1, `${id} lists sources`);
    j.sources.forEach(url => assert.match(url, /^https:\/\//));
    for (const kind of ["answer", "interrogatories", "rfp", "rfa", "rfaDeemed"]) {
      const cite = J.cite(j, kind);
      assert.ok(cite === null || (typeof cite === "string" && cite.length > 0), `${id}.${kind} cite`);
    }
    for (const kind of ["interrogatories", "rfp", "rfa"]) {
      const limit = J.limit(j, kind);
      assert.ok(limit === null || (Number.isInteger(limit) && limit > 0), `${id}.${kind} limit`);
    }
    assert.ok(Number.isInteger(J.responseDays(j)) && J.responseDays(j) > 0);
    // Every court heading has lines, and nothing is left as an unfilled template
    for (const courtType of J.courtTypes(j)) {
      const lines = J.headerLines(j, { courtType, county: "Test", district: "Ninth" });
      assert.ok(lines.length >= 1);
      lines.forEach(line => assert.doesNotMatch(line, /[{}]/));
    }
  }
});

test("unknown or missing ids fall back to Georgia, find() does not", () => {
  assert.equal(J.get("ZZ").id, "GA");
  assert.equal(J.get(undefined).id, "GA");
  assert.equal(J.find("ZZ"), null);
  assert.equal(J.find("fl").id, "FL");
  assert.equal(J.forInfo({}).id, "GA");
  assert.equal(J.forInfo({ jurisdiction: "TN" }).id, "TN");
  assert.equal(J.forCase({ caseInfo: { jurisdiction: "AL" } }).id, "AL");
  assert.equal(J.isSet({ caseInfo: {} }), false);
  assert.equal(J.isSet({ caseInfo: { jurisdiction: "SC" } }), true);
});

// --- Georgia is unchanged -------------------------------------------------------------------------

test("Georgia keeps the values the app always used", () => {
  const ga = J.get("GA");
  assert.deepEqual(J.courtTypes(ga), ["Magistrate Court", "State Court", "Superior Court"]);
  assert.equal(ga.defaultCourtType, "Superior Court");
  assert.deepEqual(J.headerLines(ga, { courtType: "Superior Court", county: "Cobb" }), ["IN THE SUPERIOR COURT OF COBB COUNTY", "STATE OF GEORGIA"]);
  assert.deepEqual(J.headerLines(ga, { courtType: "Magistrate Court", county: "Fulton" }), ["IN THE MAGISTRATE COURT OF FULTON COUNTY", "STATE OF GEORGIA"]);
  assert.equal(J.fileNoLabel(ga), "CIVIL ACTION FILE NO.:");
  assert.equal(ga.barLabel, "Georgia Bar No.");
  assert.equal(J.cite(ga, "interrogatories"), "O.C.G.A. § 9-11-33");
  assert.equal(J.cite(ga, "rfp"), "O.C.G.A. § 9-11-34");
  assert.equal(J.cite(ga, "rfa"), "O.C.G.A. § 9-11-36");
  assert.equal(J.limit(ga, "interrogatories"), 25);
  assert.equal(J.responseDays(ga), 30);
  assert.equal(J.allowsJury(ga, "Magistrate Court"), false);
  assert.equal(J.allowsJury(ga, "Superior Court"), true);
  assert.equal(ga.pleading.lawsuitFees, "O.C.G.A. § 9-15-14");
});

test("a Georgia case's documents and prompts read as before", () => {
  const ctx = { activeRole: "Plaintiff", opposingRole: "Defendant", jurisdiction: J.get("GA") };
  assert.match(DiscoveryResponse.preamble(ctx, "interrogatories", [], {}), /pursuant to O\.C\.G\.A\. § 9-11-33, and answers/);
  assert.match(DiscoveryResponse.preamble(ctx, "documentRequests", [], {}), /pursuant to O\.C\.G\.A\. § 9-11-34/);
  assert.match(DiscoveryResponse.preamble(ctx, "admissions", [], {}), /pursuant to O\.C\.G\.A\. § 9-11-36/);
  const messages = DiscoveryAI.buildMessages({ kind: "interrogatories", ctx: DiscoveryAI.buildContext({ caseInfo: {} }), existing: [], count: 3 });
  assert.match(messages[0].content, /in a Georgia civil case/);
});

// --- Each new state -------------------------------------------------------------------------------

test("Florida captions, rules and limits", () => {
  const fl = J.get("FL");
  assert.deepEqual(J.headerLines(fl, { courtType: "Circuit Court", county: "Orange", district: "Ninth" }),
    ["IN THE CIRCUIT COURT OF THE NINTH JUDICIAL CIRCUIT", "IN AND FOR ORANGE COUNTY, FLORIDA"]);
  assert.deepEqual(J.headerLines(fl, { courtType: "County Court", county: "Orange" }), ["IN THE COUNTY COURT IN AND FOR ORANGE COUNTY, FLORIDA"]);
  assert.equal(J.headerLines(fl, { courtType: "Circuit Court", county: "Orange" })[0], "IN THE CIRCUIT COURT OF THE ____ JUDICIAL CIRCUIT");
  assert.equal(J.fileNoLabel(fl), "CASE NO.:");
  assert.equal(J.cite(fl, "answer"), "Fla. R. Civ. P. 1.140(a)");
  assert.equal(J.answerDays(fl), 20);
  assert.equal(J.limit(fl, "interrogatories"), 30);
  assert.equal(J.cite(fl, "interrogatories"), "Fla. R. Civ. P. 1.340");
});

test("Alabama captions, rules and limits", () => {
  const al = J.get("AL");
  assert.deepEqual(J.headerLines(al, { courtType: "Circuit Court", county: "Jefferson" }), ["IN THE CIRCUIT COURT OF JEFFERSON COUNTY, ALABAMA"]);
  assert.equal(J.limit(al, "interrogatories"), 40);
  assert.equal(J.answerDays(al), 30);
  assert.equal(J.cite(al, "rfa"), "Ala. R. Civ. P. 36");
});

test("South Carolina captions, rules and limits", () => {
  const sc = J.get("SC");
  assert.deepEqual(J.headerLines(sc, { courtType: "Court of Common Pleas", county: "Charleston" }),
    ["STATE OF SOUTH CAROLINA", "COUNTY OF CHARLESTON", "IN THE COURT OF COMMON PLEAS"]);
  assert.equal(J.headerLines(sc, { courtType: "Court of Common Pleas", county: "Charleston", district: "Ninth" }).pop(), "NINTH JUDICIAL CIRCUIT");
  assert.equal(J.limit(sc, "interrogatories"), null, "the cap is not confirmed, so none is shown");
  assert.equal(J.answerDays(sc), 30);
});

test("Tennessee captions, rules and limits", () => {
  const tn = J.get("TN");
  assert.deepEqual(J.headerLines(tn, { courtType: "Circuit Court", county: "Davidson" }), ["IN THE CIRCUIT COURT FOR DAVIDSON COUNTY, TENNESSEE"]);
  assert.deepEqual(J.headerLines(tn, { courtType: "Chancery Court", county: "Shelby" }), ["IN THE CHANCERY COURT FOR SHELBY COUNTY, TENNESSEE"]);
  assert.equal(J.limit(tn, "interrogatories"), null);
  assert.equal(J.answerDays(tn), 30);
  assert.equal(tn.barLabel, "Tennessee BPR No.");
});

test("federal court uses the district in the heading", () => {
  const us = J.get("US");
  assert.deepEqual(J.headerLines(us, { courtType: "District Court", county: "Northern District of Georgia" }),
    ["IN THE UNITED STATES DISTRICT COURT", "FOR THE NORTHERN DISTRICT OF GEORGIA"]);
  assert.equal(J.limit(us, "interrogatories"), 25);
  assert.equal(J.answerDays(us), 21);
});

test("a court type from another jurisdiction is replaced by the default one", () => {
  assert.equal(J.validCourtType(J.get("FL"), "Superior Court"), "Circuit Court");
  assert.equal(J.validCourtType(J.get("FL"), "county court"), "County Court");
  // A heading for an unknown court still reads sensibly
  assert.deepEqual(J.headerLines(J.get("AL"), { courtType: "Superior Court", county: "Mobile" }).length, 1);
});

test("unknown values give a neutral placeholder, never a guess", () => {
  const fake = { rules: { interrogatories: { cite: null, limit: null }, discoveryResponse: {} } };
  assert.equal(J.cite(fake, "interrogatories"), null);
  assert.equal(J.citeOr(fake, "interrogatories"), "the applicable rules of civil procedure");
  assert.equal(J.limit(fake, "interrogatories"), null);
  assert.equal(J.responseDays(fake), 30);
  assert.equal(J.pleadingCite(J.get("FL"), "lawsuitFees"), null);
});

// --- Wired through the logic modules --------------------------------------------------------------

test("the interrogatory limit follows the case's jurisdiction, and a case setting still wins", () => {
  const caseOf = (id, extra = {}) => ({ caseInfo: { jurisdiction: id }, ...extra });
  assert.equal(DiscoveryAI.limitFor({}, "interrogatories"), 25, "a case with no jurisdiction keeps the old default");
  assert.equal(DiscoveryAI.limitFor(caseOf("GA"), "interrogatories"), 25);
  assert.equal(DiscoveryAI.limitFor(caseOf("FL"), "interrogatories"), 30);
  assert.equal(DiscoveryAI.limitFor(caseOf("AL"), "interrogatories"), 40);
  assert.equal(DiscoveryAI.limitFor(caseOf("TN"), "interrogatories"), null);
  assert.equal(DiscoveryAI.limitFor(caseOf("FL", { discoveryLimits: { interrogatories: 12 } }), "interrogatories"), 12);
  assert.equal(DiscoveryAI.limitFor(caseOf("FL"), "documentRequests"), null);
});

test("AI prompts name the case's jurisdiction", () => {
  const info = (id) => ({ caseInfo: { jurisdiction: id }, partyRole: "PLAINTIFF" });
  const rogs = (id) => DiscoveryAI.buildMessages({ kind: "interrogatories", ctx: DiscoveryAI.buildContext(info(id)), existing: [], count: 3 })[0].content;
  assert.match(rogs("FL"), /in a Florida civil case/);
  assert.match(rogs("US"), /in a federal civil case/);
  assert.doesNotMatch(rogs("TN"), /Georgia/);
  const resp = (id) => ResponseAI.buildMessages({ kind: "interrogatories", ctx: ResponseAI.buildContext(info(id)), list: [] })[0].content;
  assert.match(resp("SC"), /in a South Carolina civil case/);
  const read = (fn, jurisdiction) => fn({ jurisdiction, chunk: { text: "x" }, tRefs: [], cRefs: [] })[0].content;
  assert.match(read(AnswerIngest.buildMessages, "AL"), /in an Alabama civil case/);
  assert.match(read(AnswerIngest.buildMessages, undefined), /Georgia civil case/);
  assert.match(DocIngest.buildMessages({ jurisdiction: "TN", docType: "discovery", chunk: { text: "x" }, tRefs: [], cRefs: [] })[0].content, /Tennessee civil case/);
});

test("discovery documents cite the case's own rules, or neutral wording when none is known", () => {
  const ctxFor = (id) => ({ activeRole: "Defendant", opposingRole: "Plaintiff", jurisdiction: J.get(id) });
  assert.match(DiscoveryResponse.preamble(ctxFor("FL"), "interrogatories", [], {}), /pursuant to Fla\. R\. Civ\. P\. 1\.340, and answers/);
  assert.match(DiscoveryResponse.preamble(ctxFor("SC"), "admissions", [], {}), /pursuant to Rule 36, SCRCP/);
  const unknown = { activeRole: "Defendant", opposingRole: "Plaintiff", jurisdiction: { rules: { rfa: { cite: null } } } };
  assert.match(DiscoveryResponse.preamble(unknown, "admissions", [], {}), /pursuant to the applicable rules of civil procedure, and responds/);
});

test("the response deadline defaults come from the jurisdiction, and a case setting wins", () => {
  assert.equal(DocInstructions.responseDays({ info: { jurisdiction: "FL" } }), 30);
  assert.equal(DocInstructions.responseDays({ info: { jurisdiction: "FL", responseDays: 45 } }), 45);
  assert.equal(DocInstructions.responseDays({ info: {} }), 30);
  assert.equal(ActionItems.responseDays({ caseInfo: { jurisdiction: "TN" } }), 30);
  assert.equal(ActionItems.responseDays({ caseInfo: { responseDays: 40 } }), 40);
});

test("values entered from memory are marked, and coverage lists checked, unchecked and missing values", () => {
  assert.equal(J.isChecked(J.get("US"), "answer"), true);
  assert.equal(J.isChecked(J.get("CA"), "answer"), false);
  assert.equal(J.isChecked(J.get("GA"), "mail"), false);
  assert.match(J.ruleSource(J.get("CA"), "answer"), /^https:\/\//);
  const sc = Object.fromEntries(J.coverage(J.get("SC")).map(c => [c.key, c]));
  assert.equal(sc.answer.status, "checked");
  assert.equal(sc.interrogatories.status, "missing"); // left null on purpose
  assert.equal(sc.rfp.status, "unchecked");
  assert.ok(J.coverage(null).every(c => c.status === "missing"));
  assert.equal(J.ALL_STATES.length, 52);
  for (const id of J.list().map(j => j.id)) assert.ok(J.ALL_STATES.some(s => s.id === id), id);
});

test("the states entered from memory are marked unchecked and say where to check (#315)", () => {
  const memory = IDS.filter(id => J.get(id).fromMemory);
  assert.ok(memory.length >= 40);
  for (const id of memory) {
    const j = J.get(id);
    for (const kind of ["answer", "interrogatories", "rfp", "rfa", "discoveryResponse"]) {
      if (j.rules[kind] && (j.rules[kind].cite || j.rules[kind].days)) assert.equal(J.isChecked(j, kind), false, `${id}.${kind}`);
    }
    assert.match(J.ruleSource(j, "answer"), /^https:\/\//);
    assert.match(j.verification, /from memory/);
  }
});

test("each state's counts and rules as entered (#315)", () => {
  const expect = {
    NY: [20, null, "CPLR 3130"], NJ: [35, null, "N.J. Ct. R. 4:17"], OH: [28, 40, "Ohio Civ.R. 33"], IL: [30, 30, "Ill. S. Ct. R. 213"],
    MI: [21, 20, "MCR 2.309"], MN: [21, 50, "Minn. R. Civ. P. 33.01"], MD: [30, 30, "Md. Rule 2-421"], MO: [30, 25, "Mo. Sup. Ct. R. 57.01"],
    WI: [20, 25, "Wis. Stat. § 804.08"], LA: [21, 35, "La. C.C.P. art. 1457"], AZ: [20, 40, "Ariz. R. Civ. P. 33"], CO: [21, 30, "C.R.C.P. 33; C.R.C.P. 26(b)(2)"],
    PA: [20, null, "Pa.R.C.P. 4005"], WA: [20, null, "CR 33"], OR: [30, null, null], CT: [null, null, "Conn. Practice Book § 13-2"], NH: [null, null, null]
  };
  for (const [id, [answer, cap, interrogatories]] of Object.entries(expect)) {
    const j = J.get(id);
    assert.equal(J.answerDays(j), answer, `${id} answer`);
    assert.equal(J.limit(j, "interrogatories"), cap, `${id} cap`);
    assert.equal(J.cite(j, "interrogatories"), interrogatories, `${id} cite`);
  }
  assert.equal(J.responseDays(J.get("NJ")), 60);
  assert.equal(J.responseDays(J.get("MA")), 45);
  assert.equal(J.responseDays(J.get("IL")), 28);
  assert.equal(J.citeOr(J.get("NH"), "interrogatories"), J.NEUTRAL_RULES);
  assert.deepEqual(J.headerLines(J.get("NY"), { county: "Kings" }), ["SUPREME COURT OF THE STATE OF NEW YORK", "COUNTY OF KINGS"]);
  assert.deepEqual(J.headerLines(J.get("MN"), { county: "Hennepin" }), ["STATE OF MINNESOTA", "COUNTY OF HENNEPIN", "DISTRICT COURT"]);
  const cov = Object.fromEntries(J.coverage(J.get("OR")).map(c => [c.key, c.status]));
  assert.equal(cov.answer, "unchecked");
  assert.equal(cov.interrogatories, "missing");
});
