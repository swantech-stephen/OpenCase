const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/important-papers");
const DeadlineRules = require("../modules/deadline-rules");

test("important papers: add, mask numbers, validate", () => {
  const c = {};
  assert.ok(P.add(c, {}).error);
  assert.ok(P.add(c, { kind: "spaceship" }).error);
  assert.ok(P.add(c, { kind: "passport", expires: "next year" }).error);
  assert.match(P.warnings(c).join(" "), /hardest to replace/);
  const x = P.add(c, { kind: "passport", whose: "Sam", number: "C0-123-45678", where: "Fire safe", expires: "2028-03-01" }).paper;
  assert.strictEqual(x.last4, "5678"); assert.strictEqual(x.id, "P1");
  assert.ok(!JSON.stringify(c).includes("123456"), "full number never stored");
  P.update(c, "P1", { number: "999-88-7777" }); assert.strictEqual(P.read(c)[0].last4, "7777");
  assert.ok(P.update(c, "P9", {}).error); assert.ok(P.update(c, "P1", { kind: "x" }).error);
  P.add(c, { kind: "deed", whose: "Sam and Alex" });
  const w = P.warnings(c, { today: "2027-07-01" }).join(" ");
  assert.match(w, /Passport \(Sam\) expires 2028-03-01\. Start renewing now; many countries/);
  assert.match(w, /1 paper doesn't say where/); assert.match(w, /Not listed yet: will or trust, power of attorney, health care directive/); assert.match(w, /2 of 2 have no scan/);
  assert.match(P.warnings(c, { today: "2028-04-01" }).join(" "), /expired 2028-03-01/);
  assert.deepStrictEqual(P.analysis(c, { today: "2027-01-01" }).renewNow, []);
});

test("important papers: printout and deadlines", () => {
  const c = {};
  P.add(c, { kind: "will", whose: "Sam", where: "Lawyer's office", tellWho: "Alex" });
  P.add(c, { kind: "title", label: "Truck title", whose: "Sam", where: "Fire safe", number: "1FTFW1E50NFA12345" });
  P.add(c, { kind: "id", whose: "Sam", where: "Wallet", expires: "2099-05-01" });
  const h = P.printoutHtml(c, { owner: "Sam", today: "2099-01-01" });
  assert.match(h, /<h4>Lawyer&#39;s office<\/h4>/); assert.match(h, /Truck title, Sam \(ending 2345\)/); assert.match(h, /Knows where: Alex/); assert.match(h, /not a will/);
  assert.ok(!h.includes("12345F") && !h.includes("NFA1"));
  const ids = DeadlineRules.list({ importantPapers: c.importantPapers }).filter(e => e.kind === "important-papers");
  assert.deepStrictEqual(ids.map(e => [e.id, e.due]), [["papers-P3", "2099-03-02"]]);
  assert.ok(P.remove(c, "P1").removed); assert.ok(P.remove(c, "P1").error);
});
