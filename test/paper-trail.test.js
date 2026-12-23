// Paper behind the money (#1403): money lines with and without a paper, and the page that looks like the paper
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/paper-trail");

const page = text => ({ rawText: text });
const matter = () => ({
  exhibits: [
    { id: "Exhibit 1", description: "The fall feed receipt.", pages: [page("BROWN'S FEED & SEED\nSeptember 21, 2026\nLayer pellets $119.40\nTOTAL $186.40")] },
    { id: "Exhibit 2", description: "Hardware receipt", pages: [page("ROWAN HARDWARE\n06/02/2026\nknotter twine disc 58.20\nTOTAL 58.20")] },
    { id: "Exhibit 3", description: "Tire shop", pages: [page("Hill Tire\n06/19/2026\nOil change and rotation\nTotal due $84.00"), page("Hill Tire, page 2\nThank you")] },
    { id: "Exhibit 4", description: "A letter", pages: [page("Dear neighbor, the fence is leaning. July 2, 2026.")] },
    { id: "Exhibit 5", description: "Twin A", pages: [page("Corner Store 08/01/2026 Total $20.00 twine")] },
    { id: "Exhibit 6", description: "Twin B", pages: [page("Corner Store 08/01/2026 Total $20.00 twine")] }
  ],
  payments: { lines: [
    { id: "a", date: "2026-09-21", description: "Brown's Feed & Seed, fall feed order", amount: 18640, kind: "receipt", cite: "Exhibit 1, Pg 1", source: "you" },
    { id: "b", date: "2026-06-02", description: "Knotter twine disc for the baler", amount: 5820, kind: "payment", cite: "", source: "you" },
    { id: "c", date: "2026-06-20", description: "Truck oil change", amount: 8400, kind: "payment", cite: "", source: "you" },
    { id: "d", date: "2026-07-30", description: "Cash for hay", amount: 30000, kind: "payment", cite: "", source: "you" },
    { id: "e", date: "2026-08-01", description: "Twine", amount: 2000, kind: "payment", cite: "", source: "you" },
    { id: "f", date: "2025-12-05", description: "Seed deposit", amount: 7000, kind: "payment", cite: "", source: "you" }] }
});

test("a year's lines: which have a paper, and the page that looks like the paper for the rest", () => {
  const r = T.build(matter(), { year: "2026" });
  assert.deepStrictEqual([r.lines, r.backed, r.amount, r.amountBacked, r.suggested], [5, 1, 64860, 18640, 2]);
  assert.deepStrictEqual(r.bare.map(b => [b.id, b.match && b.match.cite]), [["b", "Exhibit 2, Pg 1"], ["c", "Exhibit 3, Pg 1"], ["d", null], ["e", null]]);
  assert.strictEqual(r.bare[0].match.why, 'prints the same amount, the same date, the words "knotter", "twine", "disc"');
  assert.strictEqual(r.bare[1].match.why, 'prints the same amount, a date within a week, the word "change"');
  assert.deepStrictEqual(r.years, ["2026", "2025"]);
  assert.strictEqual(T.build(matter()).lines, 6);
  assert.strictEqual(T.build({}).lines, 0);
});

test("a page is offered only when it stands out", () => {
  const c = matter();
  // Two pages equally like the paper: neither is offered (line e, above). A page already cited isn't offered again.
  c.payments.lines.push({ id: "g", date: "2026-09-21", description: "Feed again", amount: 18640, kind: "payment", cite: "" });
  assert.strictEqual(T.build(c, { year: "2026" }).bare.find(b => b.id === "g").match, null);
  // The same amount with nothing else in common is not enough
  c.payments.lines.push({ id: "h", date: "2026-01-10", description: "Vet", amount: 5820, kind: "payment", cite: "" });
  const r = T.build(c, { year: "2026" });
  assert.strictEqual(r.bare.find(b => b.id === "h").match, null);
  // Two lines that want the same page: neither gets it
  c.payments.lines.push({ id: "i", date: "2026-06-03", description: "Twine disc", amount: 5820, kind: "payment", cite: "" });
  const both = T.build(c, { year: "2026" }).bare;
  assert.deepStrictEqual([both.find(b => b.id === "b").match, both.find(b => b.id === "i").match], [null, null]);
});

test("amounts and dates as printed", () => {
  assert.ok(T.prints("Total 1,186.40", 118640) && T.prints("TOTAL $75", 7500) && T.prints("75.00", 7500));
  assert.ok(!T.prints("Total 186.405", 18640) && !T.prints("2186.40", 18640) && !T.prints("$750", 7500) && !T.prints("anything", 0));
  assert.deepStrictEqual(T.datesOn("Dated 06/02/2026 and Sept. 21, 2026; due 2026-10-01. Not a date: 99/99/2026."), ["2026-06-02", "2026-09-21", "2026-10-01"]);
});

test("linking: one line, every suggestion, and what is refused", () => {
  const c = matter();
  assert.match(T.link(c, "zzz", "Exhibit 2, Pg 1").error, /isn't there/);
  assert.match(T.link(c, "a", "Exhibit 2, Pg 1").error, /already has a paper/);
  assert.match(T.link(c, "b", "Exhibit 9, Pg 1").error, /isn't in the matter/);
  assert.strictEqual(T.link(c, "b", "Exhibit 2, Pg 1").cite, "Exhibit 2, Pg 1");
  assert.deepStrictEqual(T.linkSuggested(c, { year: "2026" }).map(l => [l.id, l.cite]), [["c", "Exhibit 3, Pg 1"]]);
  const after = T.build(c, { year: "2026" });
  assert.deepStrictEqual([after.backed, after.suggested, after.bare.map(b => b.id)], [3, 0, ["d", "e"]]);
  assert.strictEqual(T.linkSuggested(matter(), { ids: ["c"] }).length, 1);
});

test("the text says what has a paper and what doesn't", () => {
  const text = T.text(T.build(matter(), { year: "2026" }));
  assert.match(text, /^1 of 5 money lines for 2026 have a paper behind them \(\$186\.40 of \$648\.60\)\.\nWith no paper:/);
  assert.match(text, /  - Jun 2: Knotter twine disc for the baler, \$58\.20\. Looks like Exhibit 2, Pg 1 \(prints the same amount/);
  assert.match(text, /  - Jul 30: Cash for hay, \$300\.00\. No kept page stands out as its paper\./);
  assert.strictEqual(T.text(T.build({}, { year: "2024" })), "No money lines for 2024.");
});

test("equipment costs that never made it into Money (#1406): listed, added, and matched to a line once", () => {
  const c = { payments: { lines: [{ id: "a", date: "2026-05-14", description: "Tractor service", amount: 41275, kind: "receipt", cite: "Exhibit 2, Pg 1" }] },
    equipment: [
      { id: "t", name: "Utility tractor", log: [{ id: "l1", date: "2026-05-12", what: "service", text: "250-hour service", cost: 41275 }, { id: "l2", date: "2026-11-01", what: "service", text: "Second service the same price", cost: 41275 }, { id: "l3", date: "2026-07-01", what: "note", text: "Looked it over", cost: 0 }] },
      { id: "k", name: "Farm truck", log: [{ id: "l4", date: "2026-06-20", what: "service", text: "Oil change and tire rotation.", cost: 8400 }, { id: "l5", date: "2025-06-20", what: "service", text: "Oil change", cost: 7900 }] }] };
  // The May service is the money line two days later; the November one at the same price is not
  assert.deepStrictEqual(T.unlogged(c, { year: "2026" }).map(e => [e.key, e.item, e.cost]), [["k:l4", "Farm truck", 8400], ["t:l2", "Utility tractor", 41275]]);
  assert.strictEqual(T.unlogged(c).length, 3);
  assert.deepStrictEqual(T.lineFor(T.unlogged(c, { year: "2026" })[0]), { date: "2026-06-20", description: "Farm truck: Oil change and tire rotation.", amount: 8400, kind: "payment", cite: "", source: "you" });
  assert.match(T.unloggedText(T.unlogged(c, { year: "2026" })), /^On the equipment log but not in Money:\n  - Jun 20: Farm truck, Oil change and tire rotation\., \$84\.00\n  - Nov 1: /);
  assert.strictEqual(T.unloggedText([]), "");
  const added = T.addUnlogged(c, { year: "2026", keys: ["k:l4"] });
  assert.deepStrictEqual(added.map(l => [l.date, l.amount, l.cite, l.source]), [["2026-06-20", 8400, "", "you"]]);
  assert.deepStrictEqual(T.unlogged(c, { year: "2026" }).map(e => e.key), ["t:l2"]);
  assert.strictEqual(T.addUnlogged(c, { year: "2026" }).length, 1);
  assert.deepStrictEqual([T.unlogged(c, { year: "2026" }).length, T.addUnlogged(c, { year: "2026" }).length], [0, 0]);
  // The new lines have no paper yet
  assert.strictEqual(T.build(c, { year: "2026" }).bare.length, 2);
});
