const test = require("node:test");
const assert = require("node:assert");
const Concordance = require("../modules/concordance");

const page = (text, sha) => ({ rawText: text, ...(sha ? { original: { id: sha.slice(0, 6), sha256: sha } } : {}) });
const SHA = "a".repeat(64);

function sample() {
  return {
    partyRole: "PLAINTIFF",
    exhibits: [
      { id: "Exhibit 1", uid: "k1", userDescription: "Lease agreement", pages: [page("This lease is made between the parties on the first day of May for the apartment at 12 Elm Street, unit 4.", SHA)] },
      { id: "Exhibit 2", uid: "k2", userDescription: "Email of May 3 about the deposit", pages: [page("From: landlord\nThe deposit will not be returned because of carpet damage in the living room and kitchen.")] },
      { id: "Exhibit 3", uid: "k3", userDescription: "Their copy of the lease", pages: [page("DEF000010 lease page one", SHA), page("DEF000011 lease page two")] }
    ],
    trialExhibits: ["k2"],
    theirProductions: [{ id: "p1", date: "2026-03-01", label: "First production", keys: ["k3"] }]
  };
}

test("copies of one document share a row with every number it goes by", () => {
  const c = sample();
  Concordance.addAlias(c, "Exhibit 1", { role: "complaint", label: "Exhibit A", where: "Complaint" });
  Concordance.addAlias(c, "Exhibit 3", { role: "theirs", label: "Exhibit B", where: "Def. Motion for Summary Judgment" });
  const rows = Concordance.rows(c);
  assert.strictEqual(rows.length, 2);
  const lease = rows.find(r => r.keys.includes("k1"));
  assert.deepStrictEqual(lease.ours, ["Exhibit 1", "Exhibit 3"]);
  assert.deepStrictEqual(lease.theirBates, ["DEF000010 – DEF000011"]);
  assert.deepStrictEqual(lease.aliases.map(a => a.label), ["Exhibit A", "Exhibit B"]);
  assert.ok(lease.bates.length === 1, "our Bates for our copy only, not for the copy they produced");
  const email = rows.find(r => r.keys.includes("k2"));
  assert.deepStrictEqual(email.trial, ["P-1"]);
});

test("lookup finds a document by their exhibit letter, a Bates number inside a range, or a trial number", () => {
  const c = sample();
  Concordance.addAlias(c, "Exhibit 3", { role: "theirs", label: "Exhibit B", where: "Def. MSJ" });
  Concordance.addAlias(c, "Exhibit 2", { role: "complaint", label: "Exhibit B", where: "Complaint" });
  const their = Concordance.lookup(c, "What is Defendant's Exhibit B?".replace(/^What is |\?$/g, ""));
  assert.ok(their[0].row.keys.includes("k3"), "their Exhibit B is the lease, not the complaint's Exhibit B");
  assert.ok(Concordance.lookup(c, "DEF000011")[0].row.keys.includes("k3"));
  assert.ok(Concordance.lookup(c, "P-1")[0].row.keys.includes("k2"));
  assert.ok(Concordance.lookup(c, "our Exhibit 2")[0].row.keys.includes("k2"));
  assert.deepStrictEqual(Concordance.lookup(c, "Exhibit Z"), []);
});

test("aliases: no duplicates, a label is required, and one can be removed", () => {
  const c = sample();
  assert.ok(!Concordance.addAlias(c, "Exhibit 1", { role: "depo", label: "Exhibit 7", where: "Smith deposition" }).error);
  assert.ok(Concordance.addAlias(c, "exhibit 1", { role: "depo", label: "Ex. 7", where: "Smith deposition" }).already);
  assert.ok(Concordance.addAlias(c, "Exhibit 1", { role: "depo", label: "" }).error);
  assert.ok(Concordance.addAlias(c, "Exhibit 9", { label: "A" }).error);
  assert.strictEqual(Concordance.addAlias(c, "1", { role: "nonsense", label: "Q" }).alias.role, "other");
  assert.ok(Concordance.removeAlias(c, "Exhibit 1", 0));
  assert.strictEqual(c.exhibits[0].aliases.length, 1);
});

test("reading the table changes nothing and prints every row", () => {
  const c = sample();
  delete c.theirProductions;
  const before = JSON.stringify(c);
  const html = Concordance.html(c);
  assert.ok(html.includes("data-concordance") && html.includes("Exhibit 2"));
  Concordance.rows(c);
  assert.strictEqual(JSON.stringify(c).replace(/"uid":"[^"]+",?/g, ""), before.replace(/"uid":"[^"]+",?/g, ""));
  assert.match(Concordance.lineOf(Concordance.rows(c)[1]), /Exhibit 2 = P-1/);
});
