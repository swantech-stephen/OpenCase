// Run with: npm test
// The Definitions and Instructions sections added to generated discovery documents.
const test = require("node:test");
const assert = require("node:assert/strict");
const DocDefinitions = require("../modules/doc-definitions");
const DocInstructions = require("../modules/doc-instructions");

const KINDS = ["interrogatories", "rfp", "rfa"];

/** A document context shaped like getDocumentContext(), for a plaintiff serving the defendant */
function makeCtx(info = {}) {
  return {
    info: { courtType: "Superior Court", caseNumber: "26-CV-00101", ...info },
    plaintiff: "Penelope Porcino",
    defendant: "Ulric Wolfe",
    countyName: "Hollowbrook",
    caseNo: "26-CV-00101",
    activeRole: "Plaintiff",
    opposingRole: "Defendant",
    activeParty: "Penelope Porcino",
    opposingParty: "Ulric Wolfe"
  };
}

const text = html => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("definitions cover every standard term for each document type", () => {
  for (const kind of KINDS) {
    const body = text(DocDefinitions.build(makeCtx(), kind));
    assert.match(body, /DEFINITIONS/);
    for (const term of ["“You” and “Your”", "“Document”", "“Communication”", "“Person”", "“Identify”", "“Relating to”", "“And” and “or”", "Singular, plural and tense"]) {
      assert.ok(body.includes(term), `${kind} is missing ${term}`);
    }
    assert.match(body, /electronically stored information/);
    assert.match(body, /tense/);
  }
});

test("definitions fill in the party names and case from the case info", () => {
  const body = text(DocDefinitions.build(makeCtx(), "interrogatories"));
  assert.match(body, /“You” and “Your” mean Defendant Ulric Wolfe/);
  assert.match(body, /“Plaintiff” means Penelope Porcino/);
  assert.match(body, /“Defendant” means Ulric Wolfe/);
  assert.match(body, /Civil Action File No\. 26-CV-00101, pending in the Superior Court, Hollowbrook County/);
});

test("when the defense is serving, You means the plaintiff", () => {
  const ctx = { ...makeCtx(), activeRole: "Defendant", opposingRole: "Plaintiff", opposingParty: "Penelope Porcino" };
  assert.match(text(DocDefinitions.build(ctx, "rfa")), /“You” and “Your” mean Plaintiff Penelope Porcino and anyone acting .* on Plaintiff’s behalf/);
});

test("names that are still blank show a fill-in instead of an empty gap", () => {
  const ctx = { ...makeCtx(), plaintiff: "", defendant: "", opposingParty: "", caseNo: "" };
  const body = text(DocDefinitions.build(ctx, "rfp"));
  assert.match(body, /“Plaintiff” means \[Plaintiff\]/);
  assert.match(body, /“You” and “Your” mean Defendant \[Defendant\]/);
  assert.match(body, /“Action” means this lawsuit, pending in the Superior Court/);
});

test("party names are HTML-escaped", () => {
  const html = DocDefinitions.build({ ...makeCtx(), plaintiff: "A <b>&</b> B", opposingParty: 'X "Y"' }, "rfp");
  assert.ok(!html.includes("<b>&</b>"));
  assert.ok(html.includes("A &lt;b&gt;&amp;&lt;/b&gt; B"));
  assert.ok(html.includes("X &quot;Y&quot;"));
});

test("each document type adds only the definitions it needs", () => {
  assert.match(text(DocDefinitions.build(makeCtx(), "rfp")), /“Possession, custody or control”/);
  assert.doesNotMatch(text(DocDefinitions.build(makeCtx(), "interrogatories")), /Possession, custody or control/);
  assert.match(text(DocDefinitions.build(makeCtx(), "rfa")), /“Admit”/);
  assert.doesNotMatch(text(DocDefinitions.build(makeCtx(), "rfp")), /“Admit”/);
});

test("definitions are numbered 1, 2, 3 in order", () => {
  const body = text(DocDefinitions.build(makeCtx(), "rfp"));
  const numbers = [...body.matchAll(/(\d+)\. (?:“|Singular)/g)].map(m => Number(m[1]));
  assert.deepEqual(numbers, numbers.map((_, i) => i + 1));
  assert.ok(numbers.length >= 10);
});

test("instructions state the deadline, objections and the duty to supplement for each type", () => {
  for (const kind of KINDS) {
    const body = text(DocInstructions.build(makeCtx(), kind));
    assert.match(body, /INSTRUCTIONS/);
    assert.match(body, /within thirty \(30\) days after service/, kind);
    assert.match(body, /objection with specificity/, kind);
    assert.match(body, /supplement or correct/, kind);
    assert.match(body, /Defendant’s response/, kind);
  }
});

test("interrogatories are answered separately, fully and under oath, with a privilege log", () => {
  const body = text(DocInstructions.build(makeCtx(), "interrogatories"));
  assert.match(body, /separately and fully, in writing and under oath/);
  assert.match(body, /privilege log/);
  assert.doesNotMatch(body, /deemed admitted/);
});

test("requests for production cover privilege logs, organizing and labeling, and lost documents", () => {
  const body = text(DocInstructions.build(makeCtx(), "rfp"));
  assert.match(body, /privilege log/);
  assert.match(body, /organize and label/);
  assert.match(body, /possession, custody or control/);
  assert.match(body, /lost, discarded or destroyed/);
  assert.doesNotMatch(body, /under oath/);
});

test("requests for admission say what happens when You do not respond", () => {
  const body = text(DocInstructions.build(makeCtx(), "rfa"));
  assert.match(body, /Failure to respond/);
  assert.match(body, /deemed admitted unless, within thirty \(30\) days after service, You serve a written answer or objection/);
  assert.match(body, /admit it, deny it, or state in detail/);
  assert.doesNotMatch(body, /privilege log/);
});

test("the response deadline is a case setting", () => {
  const ctx = makeCtx({ responseDays: 45 });
  assert.equal(DocInstructions.daysPhrase(ctx), "forty-five (45) days");
  for (const kind of KINDS) assert.match(text(DocInstructions.build(ctx, kind)), /within forty-five \(45\) days after service/);
  assert.match(text(DocInstructions.build(makeCtx({ responseDays: "20" }), "rfa")), /within twenty \(20\) days/);
});

test("a missing or invalid deadline falls back to thirty days", () => {
  for (const bad of [undefined, null, "", "abc", 0, -5, 366]) {
    assert.equal(DocInstructions.responseDays(makeCtx({ responseDays: bad })), 30, String(bad));
  }
  assert.equal(DocInstructions.daysPhrase(makeCtx()), "thirty (30) days");
  assert.equal(DocInstructions.daysPhrase(makeCtx({ responseDays: 1 })), "one (1) day");
  assert.equal(DocInstructions.daysPhrase(makeCtx({ responseDays: 120 })), "120 days");
});

test("each section can be turned off separately and is on by default", () => {
  assert.ok(DocDefinitions.isEnabled(makeCtx()));
  assert.ok(DocInstructions.isEnabled(makeCtx()));
  for (const kind of KINDS) {
    assert.equal(DocDefinitions.build(makeCtx({ includeDefinitions: false }), kind), "");
    assert.notEqual(DocInstructions.build(makeCtx({ includeDefinitions: false }), kind), "");
    assert.equal(DocInstructions.build(makeCtx({ includeInstructions: false }), kind), "");
    assert.notEqual(DocDefinitions.build(makeCtx({ includeInstructions: false }), kind), "");
    assert.notEqual(DocDefinitions.build(makeCtx({ includeDefinitions: true }), kind), "");
  }
});

test("an unknown document type is an error, not a silent empty section", () => {
  assert.throws(() => DocDefinitions.build(makeCtx(), "motion"), /Unknown discovery document kind/);
  assert.throws(() => DocInstructions.build(makeCtx(), "motion"), /Unknown discovery document kind/);
});

test("the sections print black on white and keep each paragraph and heading together across pages", () => {
  for (const html of [DocDefinitions.build(makeCtx(), "rfp"), DocInstructions.build(makeCtx(), "rfp")]) {
    assert.match(html, /color: #000; background: #fff/);
    assert.doesNotMatch(html, /color:\s*#(?!000)/i, "no grey or coloured text");
    assert.match(html, /page-break-after: avoid/);
    const paragraphs = html.match(/<p /g).length;
    assert.ok(html.match(/page-break-inside: avoid/g).length >= paragraphs - 1);
  }
});
