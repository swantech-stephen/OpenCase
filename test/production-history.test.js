const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../modules/production-history");

const entry = (uid, label, pages, s, e, requests) => ({ ex: { uid }, label, pages: Array(pages).fill({}), batesStart: s, batesEnd: e, originals: [{ sha256: uid + "-hash" }], requests });

test("productions are recorded and later ones can leave out what was already produced", () => {
  const data = {};
  const first = H.record(data, { date: "2026-07-06T10:00:00Z", format: "originals", forRequests: true, servedTo: "Ulric Wolfe",
    entries: [entry("a", "Exhibit 1", 2, "P-1", "P-2", [1]), { ...entry("b", "Exhibit 2", 1, "P-3", "P-3", [2]), withheld: true }], index: "csv" });
  assert.equal(first.number, 1);
  assert.equal(first.batesStart, "P-1");
  assert.equal(first.batesEnd, "P-3");
  assert.equal(H.describe(first), "Production 1 · 2026-07-06 · originals · P-1 – P-3 · 2 exhibits · RFP 1, 2 · 1 withheld · to Ulric Wolfe");

  // Exhibit 1 now also answers RFP 3: it goes to RFP 3 only; Exhibit 2 was produced for RFP 2 already; Exhibit 3 is new
  const next = [entry("a", "Exhibit 1", 2, "P-1", "P-2", [1, 3]), entry("b", "Exhibit 2", 1, "P-3", "P-3", [2]), entry("c", "Exhibit 3", 1, "P-4", "P-4", [2])];
  const sup = H.supplemental(data, next, true);
  assert.deepEqual(sup.keep.map(e => [e.label, e.requests]), [["Exhibit 1", [3]], ["Exhibit 3", [2]]]);
  assert.deepEqual(sup.dropped.map(e => e.label), ["Exhibit 2"]);
  // Not for requests: anything produced before is left out
  assert.deepEqual(H.supplemental(data, [entry("a", "Exhibit 1", 2, "P-1", "P-2"), entry("c", "Exhibit 3", 1, "P-4", "P-4")], false).keep.map(e => e.label), ["Exhibit 3"]);
});

test("a produced exhibit whose pages or Bates numbers changed is flagged", () => {
  const data = {};
  H.record(data, { date: "2026-07-06", format: "pdf", entries: [entry("a", "Exhibit 1", 2, "P-1", "P-2"), entry("b", "Exhibit 2", 1, "P-3", "P-3")] });
  const now = [entry("a", "Exhibit 1", 3, "P-1", "P-3"), entry("b", "Exhibit 2", 1, "P-3", "P-3"), entry("c", "Exhibit 3", 1, "P-4", "P-4")];
  const changes = H.changed(data, now);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].label, "Exhibit 1");
  assert.equal(changes[0].production, 1);
  assert.match(changes[0].what, /2 pages then, 3 now; Bates P-1 – P-2 then, P-1 – P-3 now/);
});

test("a production's Bates range runs from the lowest number to the highest, not letter by letter", () => {
  const cd = {};
  const p = H.record(cd, { date: "2026-03-02", entries: [
    { ex: { uid: "a" }, label: "Exhibit 1", batesStart: "DEF 9", batesEnd: "DEF 10", pages: [1, 2] },
    { ex: { uid: "b" }, label: "Exhibit 2", batesStart: "DEF 11", batesEnd: "DEF 100", pages: [1] },
    { ex: { uid: "c" }, label: "Exhibit 3", batesStart: "DEF 2", batesEnd: "DEF 8", pages: [1] }
  ] });
  assert.equal(p.batesStart, "DEF 2");
  assert.equal(p.batesEnd, "DEF 100");
});
