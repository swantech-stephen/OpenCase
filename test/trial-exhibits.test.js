const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/trial-exhibits");
const { DEMO_CASES } = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));

test("trial exhibits are numbered apart from the working numbers, and close up when one is deleted", () => {
  const data = demo();
  const docs = require("../modules/case-documents");
  const ex = docs.exhibits(data);
  const key = i => require("../modules/production-export").keyOf(ex[i]);
  assert.equal(T.prefix(data), "P-");
  T.set(data, [key(2), key(0), key(2)]);
  assert.deepEqual(T.list(data).map(t => [t.label, t.ex.id]), [["P-1", "Exhibit 3"], ["P-2", "Exhibit 1"]]);
  assert.equal(T.labelOf(data, ex[0]), "P-2");
  assert.equal(T.labelOf(data, ex[1]), "");
  data.partyRole = "DEFENDANT";
  assert.equal(T.labelOf(data, ex[0]), "D-2");
  // An exhibit deleted from the case drops out
  data.trialExhibits.unshift("gone");
  assert.deepEqual(T.list(data).map(t => t.label), ["D-1", "D-2"]);
});

test("the suggestion is the exhibits the chronology and counts cite, and the list has columns for trial", () => {
  const data = demo();
  const cited = T.suggested(data);
  assert.ok(cited.length > 0);
  T.set(data, cited);
  const html = T.listHtml(data, { title: "PLAINTIFF'S TRIAL EXHIBIT LIST" });
  for (const h of ["No.", "Exhibit", "Description", "Bates", "Offered", "Objection", "Admitted"]) assert.ok(html.includes(`>${h}</th>`), h);
  assert.equal((html.match(/<tr>/g) || []).length, cited.length + 1);
  assert.ok(html.includes(">P-1</td>"));
  assert.equal(T.fileName("P-3", "a/b:c.pdf"), "P-3 - a_b_c.pdf");
});
