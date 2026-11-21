// Run with: npm test
// Tests for the Georgia law library and ranked # search (#58)
const test = require("node:test");
const assert = require("node:assert/strict");
const Laws = require("../modules/law-references");
const Library = require("../modules/ga-law-library");

test("library: no duplicate ids or tags, every entry has citation, title and source", () => {
  const ids = new Set();
  const tags = new Set();
  for (const s of Laws.listStatutes()) {
    assert.ok(s.id && s.citation && s.title, `incomplete entry ${JSON.stringify(s)}`);
    assert.match(s.source || "", /^https:\/\//, `missing source for ${s.id}`);
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`);
    assert.ok(!tags.has(s.tag), `duplicate tag ${s.tag}`);
    ids.add(s.id);
    tags.add(s.tag);
    assert.ok(["title", "section", "rule", "federal"].includes(s.type), `bad type for ${s.id}`);
  }
});

test("library: all 53 O.C.G.A. titles are present exactly once", () => {
  const titles = Library.ENTRIES.filter(e => e.type === "title");
  assert.equal(titles.length, 53);
  for (let n = 1; n <= 53; n++) {
    assert.equal(titles.filter(t => t.titleNumber === n).length, 1, `Title ${n}`);
  }
  assert.equal(titles.find(t => t.titleNumber === 9).title, "Title 9: Civil Practice");
  assert.equal(titles.find(t => t.titleNumber === 53).title, "Title 53: Wills, Trusts, and Administration of Estates");
});

test("library: sections belong to their title and legacy ids still resolve", () => {
  for (const e of Library.ENTRIES.filter(x => x.type === "section")) {
    assert.equal(e.id, `OCGA-${e.section}`);
    assert.equal(e.citation, `O.C.G.A. § ${e.section}`);
    assert.equal(String(e.titleNumber), e.section.split("-")[0]);
  }
  for (const id of ["OCGA-9-11-8", "OCGA-9-11-12", "OCGA-9-11-26", "OCGA-9-11-33", "OCGA-9-11-34",
    "OCGA-9-11-36", "OCGA-9-11-56", "OCGA-13-6-1", "OCGA-51-1-1", "FRCP-12b6"]) {
    assert.ok(Laws.listStatutes().some(s => s.id === id), id);
  }
  assert.equal(Laws.findByTag("O.C.G.A. § 9-11-68").title, "Offer of settlement");
});

test("search: citation prefixes rank exact first", () => {
  const r = Laws.searchStatutes("9-11-3");
  assert.equal(r[0].id, "OCGA-9-11-3");
  assert.ok(r.every(s => s.citation.includes("9-11-3")));
  assert.equal(Laws.searchStatutes("#9-11-68")[0].id, "OCGA-9-11-68");
  assert.equal(Laws.searchStatutes("§ 13-6-11")[0].id, "OCGA-13-6-11");
});

test("search: 'title 9', title words and rule numbers", () => {
  assert.equal(Laws.searchStatutes("title 9")[0].id, "OCGA-TITLE-9");
  assert.equal(Laws.searchStatutes("title 53")[0].id, "OCGA-TITLE-53");
  assert.equal(Laws.searchStatutes("offer of settlement")[0].id, "OCGA-9-11-68");
  assert.equal(Laws.searchStatutes("rule 6.4")[0].id, "USCR-6.4");
  assert.equal(Laws.searchStatutes("uscr 6.4")[0].id, "USCR-6.4");
  assert.ok(Laws.searchStatutes("punitive").some(s => s.id === "OCGA-51-12-5.1"));
});

test("search: results are capped and grouped by type", () => {
  assert.equal(Laws.searchStatutes("9", null, { limit: 15 }).length, 15);
  assert.equal(Laws.searchStatutes("").length, 40);
  const groups = Laws.groupStatutes(Laws.searchStatutes("rule"));
  const types = groups.map(g => g.type);
  assert.equal(new Set(types).size, types.length);
  assert.ok(groups.every(g => g.label && g.items.length));
});

test("custom statutes keep an optional source and are searchable", () => {
  const caseData = {};
  Laws.addCustomStatute(caseData, { citation: "Local Rule 5", title: "Page limits", source: "https://example.com/r5" });
  const hit = Laws.searchStatutes("page limits", caseData)[0];
  assert.equal(hit.source, "https://example.com/r5");
  assert.equal(Laws.groupStatutes([hit])[0].type, "custom");
});
