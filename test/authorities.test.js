const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/authorities");

const page1 = "INTRODUCTION. See Smith v. Jones, 123 F.3d 456, 460 (11th Cir. 2000). Summary judgment is proper under Fed. R. Civ. P. 56(a). Id. at 461.";
const page2 = "The statute, O.C.G.A. § 9-11-56, controls, and so does 42 U.S.C. § 1983. Smith, 123 F.3d at 462. Bank of America v. Doe, 2019 WL 123456, at *2 (N.D. Ga. 2019).";
const page3 = "In re Acme Corp., 300 B.R. 10 (Bankr. N.D. Ga. 2003); Local Rule 7.1; Fed. R. Evid. 801(d)(2).";

test("finds cases, statutes and rules, with names and parentheticals", () => {
  const hits = A.find(page1 + " " + page2 + " " + page3);
  const smith = hits.find(h => h.key === "123 F.3d 456" && !h.short);
  assert.equal(smith.label, "Smith v. Jones, 123 F.3d 456 (11th Cir. 2000)");
  assert.ok(hits.some(h => h.label === "Bank of America v. Doe, 2019 WL 123456 (N.D. Ga. 2019)"), JSON.stringify(hits.map(h => h.label)));
  assert.ok(hits.some(h => h.label.startsWith("In re Acme Corp., 300 B.R. 10")));
  for (const l of ["O.C.G.A. § 9-11-56", "42 U.S.C. § 1983", "Fed. R. Civ. P. 56", "Fed. R. Evid. 801", "Local Rule 7.1"]) assert.ok(hits.some(h => h.label === l), l);
});

test("Id. and 'vol Rep at pin' count for the case they point back to", () => {
  const hits = A.find(page1 + " " + page2);
  // "Id." follows the rule, so it counts for the rule (the last authority cited)
  assert.equal(hits.filter(h => h.short === "id")[0].key, "Fed. R. Civ. P. 56");
  assert.equal(hits.filter(h => h.short === "vol")[0].key, "123 F.3d 456");
});

test("table groups, sorts and lists the pages; many pages read passim", () => {
  const groups = A.table([page1, page2, page3]);
  assert.deepEqual(groups.map(g => g.title), ["Cases", "Statutes", "Rules"]);
  const cases = groups[0].entries;
  assert.deepEqual(cases.map(e => e.label.split(",")[0]), ["Bank of America v. Doe", "In re Acme Corp.", "Smith v. Jones"]);
  assert.deepEqual(cases.find(e => e.key === "123 F.3d 456").pages, [1, 2]);
  assert.deepEqual(groups[1].entries.map(e => e.label), ["42 U.S.C. § 1983", "O.C.G.A. § 9-11-56"]);
  const many = A.table(Array.from({ length: 7 }, () => "Smith v. Jones, 123 F.3d 456 (11th Cir. 2000)."));
  assert.equal(A.pagesText(many[0].entries[0]), "passim");
  assert.equal(A.count(groups), 8);
});

test("html has both tables in one replaceable block; text for the agent", () => {
  const groups = A.table([page1, page2]);
  const headings = [{ text: "I. INTRODUCTION", level: 1, page: 1 }, { text: "A. Standard", level: 2, page: 2 }];
  const html = A.html({ headings, groups });
  assert.match(html, /^<div class="toa-block" data-toa="1">/);
  assert.match(html, /TABLE OF CONTENTS[\s\S]*TABLE OF AUTHORITIES/);
  assert.match(html, /<em>Smith v\. Jones<\/em>, 123 F\.3d 456/);
  assert.match(html, /estimated/);
  assert.equal(A.html({}), "");
  const t = A.text({ headings, groups });
  assert.match(t, /I\. INTRODUCTION \.\.\.\. 1/);
  assert.match(t, /Smith v\. Jones, 123 F\.3d 456 \(11th Cir\. 2000\) \.\.\.\. 1, 2/);
});

test("headings: h1–h4, or a short bold paragraph that reads like one", () => {
  assert.ok(A.isHeadingText("Anything", { tag: "H2" }));
  assert.ok(A.isHeadingText("II. ARGUMENT", { bold: true }));
  assert.ok(!A.isHeadingText("The defendant failed to respond.", { bold: true }));
  assert.ok(!A.isHeadingText("II. ARGUMENT"));
});

test("a heading on the line before doesn't become part of the case name", () => {
  const t = A.table(["I. INTRODUCTION\n\nSee Smith v. Jones, 123 F.3d 456 (11th Cir. 2000)."]);
  assert.equal(t[0].entries[0].label, "Smith v. Jones, 123 F.3d 456 (11th Cir. 2000)");
});

test("index of exhibits: every cite style, exhibit order, titles and missing ones (#609)", () => {
  const caseData = { documents: [
    { id: "Exhibit 1", tags: ["evidence"], userDesc: "Call log, March 2025", pages: [{ rawText: "x" }] },
    { id: "Exhibit 3", tags: ["evidence"], description: "Lease agreement", pages: [{ rawText: "y" }] }
  ] };
  const list = A.exhibits([
    "He called eleven times #[Exhibit 1, Pg 2]. The lease says so (Ex. 3 at 4).",
    "See Exhibit 12. Again Exhibit 3, Pg 1."
  ], caseData);
  assert.deepEqual(list.map(e => [e.label, e.pages, e.missing]), [["Exhibit 1", [1], false], ["Exhibit 3", [1, 2], false], ["Exhibit 12", [2], true]]);
  assert.equal(list[0].title, "Call log, March 2025");
  assert.equal(list[1].title, "Lease agreement");
  const html = A.html({ exhibits: list });
  assert.match(html, /INDEX OF EXHIBITS/);
  assert.match(html, /Exhibit 12 \(not in the case\)/);
  assert.match(A.text({ exhibits: list }), /Exhibit 3: Lease agreement \.\.\.\. 1, 2/);
  assert.deepEqual(A.exhibits(["No exhibits here. Exhibition hall."], caseData), []);
});
