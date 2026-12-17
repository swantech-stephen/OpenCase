const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/illegal-lockout");
const DeadlineRules = require("../modules/deadline-rules");

test("record, losses and validation", () => {
  const c = {};
  assert.ok(L.set(c, { happenedOn: "5/1/2026" }).error);
  assert.ok(L.set(c, { courtOrder: "maybe" }).error);
  L.set(c, { happenedOn: "2026-05-01", landlord: "Acme Rentals", address: "1 Elm St, Apt 2", locks: true, utilities: "on", shutOff: "power", courtOrder: "none", demandHours: "48" });
  assert.ok(L.addLoss(c, {}).error);
  const { loss } = L.addLoss(c, { what: "Hotel, 2 nights", amount: "$240.50" });
  L.addLoss(c, { what: "Spoiled food", amount: "85" });
  assert.strictEqual(L.total(c), 32550);
  L.removeLoss(c, loss.id);
  assert.strictEqual(L.total(c), 8500);
  assert.ok(L.removeLoss(c, "nope").error);
  assert.strictEqual(L.read(c).demandHours, 48);
});

test("dates, the state rule and warnings", () => {
  const c = { caseInfo: { jurisdiction: "TX" }, lockout: { happenedOn: "2026-05-01", locks: true, utilities: true, demandSentOn: "2026-05-02", demandHours: 24 } };
  assert.strictEqual(L.dates(c).demandAnswerBy, "2026-05-03");
  assert.strictEqual(L.state(c).id, "TX");
  const w = L.warnings(c, { today: "2026-05-03" }).join("\n");
  assert.match(w, /writ of restoration/);
  assert.match(w, /Call the utility company/);
  assert.match(w, /emergency order/);
  assert.match(w, /Information, not legal advice\./);
  assert.strictEqual(L.state({ caseInfo: { jurisdiction: "OH" } }), null);
  assert.match(L.warnings({ caseInfo: { jurisdiction: "OH" } }).join("\n"), /self-help eviction/);
  assert.match(L.warnings({ lockout: { courtOrder: "yes" } }).join("\n"), /not a lockout by the landlord/);
  assert.match(L.warnings({ lockout: { threats: true } })[0], /911/);
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "FL" }, lockout: { happenedOn: "2026-05-01", landlord: "Acme <Rentals>", address: "1 Elm St", locks: true, belongings: true, courtOrder: "none", hearingOn: "2026-05-06", demandSentOn: "2026-05-02" } };
  L.addLoss(c, { what: "Storage unit", amount: "120" });
  const h = L.demandHtml(c, { name: "Pat", today: "2026-05-02" });
  assert.match(h, /Acme &lt;Rentals&gt;/);
  assert.match(h, /give me a key and let me back in, return my belongings/);
  assert.match(h, /Fla\. Stat\. §§ 83\.67/);
  assert.match(L.motionHtml(c, { name: "Pat" }), /There is no court order/);
  assert.match(L.damagesHtml(c), /Storage unit[\s\S]*\$120\.00[\s\S]*three months&#39; rent/);
  const ids = DeadlineRules.list(c, { now: "2026-05-02" }).map(d => d.id);
  assert.ok(ids.includes("ilk-demand") && ids.includes("ilk-hearing"));
  L.set(c, { restoredOn: "2026-05-03" });
  assert.deepStrictEqual(L.deadlineEntries(c, { today: "2026-05-02" }).map(d => d.id), ["ilk-hearing"]);
});
