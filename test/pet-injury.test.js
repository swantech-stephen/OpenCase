const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/pet-injury");
const DeadlineRules = require("../modules/deadline-rules");

test("pet, provider, timeline, validation and warnings", () => {
  const c = {};
  assert.ok(P.set(c, { careOn: "Tuesday" }).error);
  assert.ok(P.set(c, { providerType: "wizard" }).error);
  assert.ok(P.set(c, { outcome: "meh" }).error);
  assert.ok(P.set(c, { ageYears: "old" }).error);
  assert.ok(P.addEvent(c, { what: " " }).error);
  P.set(c, { petName: "Rex", species: "Dog", provider: "Main St Vet", providerType: "vet", outcome: "died", careOn: "2027-01-05", ageYears: "6", vetBills: "1,200", value: "800", state: "or" });
  const r = P.read(c);
  assert.deepStrictEqual([r.ageYears, r.vetBills, r.state], [6, 120000, "OR"]);
  assert.strictEqual(P.analysis(c).total, 200000);
  let w = P.warnings(c).join(" ");
  assert.match(w, /necropsy/); assert.match(w, /anesthesia/); assert.match(w, /second vet/); assert.match(w, /property/); assert.match(w, /board complaint/); assert.match(w, /Information, not legal advice\.$/);
  assert.doesNotMatch(w, /waiver/);
  P.set(c, { providerType: "groomer" });
  assert.match(P.warnings(c).join(" "), /waiver/);
  P.addEvent(c, { on: "2027-01-07", what: "Died at home" });
  assert.strictEqual(P.addEvent(c, { on: "2027-01-05", what: "Dropped off" }).event.id, "T2");
  assert.deepStrictEqual(P.read(c).timeline.map(x => x.id), ["T2", "T1"]);
  assert.ok(P.removeEvent(c, "T9").error);
  P.attachDocs(c, ["u1", "u1"]);
  assert.deepStrictEqual(P.read(c).docs, ["u1"]);
});

test("records and demand deadlines, drafts", () => {
  const c = {};
  P.set(c, { petName: "Mo <Cat>", provider: "Happy Paws", providerType: "boarding", careOn: "2027-02-01", recordsAskedOn: "2027-02-03", demandSentOn: "2027-02-20", responseDays: "10", vetBills: "300", whatHappened: "Came home with an infected wound.", state: "WA" });
  P.addEvent(c, { on: "2027-02-01", what: "Dropped off" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "pet-injury").map(e => [e.id, e.due]).sort(), [["vet-records", "2027-02-17"], ["vet-respond", "2027-03-02"]]);
  assert.match(P.warnings(c, { today: "2027-02-18" }).join(" "), /haven't arrived/);
  assert.match(P.warnings(c, { today: "2027-03-03" }).join(" "), /No answer by 2027-03-02/);
  assert.match(P.recordsHtml(c, {}), /incident report/);
  const dem = P.demandHtml(c, { today: "2027-02-20" });
  assert.match(dem, /Mo &lt;Cat&gt;/); assert.match(dem, /Vet bills: \$300\.00/); assert.match(dem, /March 2, 2027/); assert.match(dem, /Dropped off/);
  assert.match(P.boardHtml(c, {}), /WA Attorney General/);
  P.set(c, { providerType: "vet" });
  assert.match(P.boardHtml(c, {}), /Veterinary Medical Board/);
  P.set(c, { recordsGotOn: "2027-02-10", answer: "Denied" });
  assert.strictEqual(P.deadlineEntries(c).length, 0);
});
