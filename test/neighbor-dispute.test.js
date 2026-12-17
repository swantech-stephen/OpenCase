const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/neighbor-dispute");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(N.set(c, { state: "ZZ" }).error, /State/);
  assert.match(N.set(c, { kind: "ghost" }).error, /Kind/);
  assert.match(N.set(c, { survey: "maybe" }).error, /Survey/);
  assert.match(N.set(c, { hoa: "?" }).error, /HOA/);
  assert.match(N.set(c, { damageOn: "June" }).error, /damageOn/);
  assert.match(N.set(c, { replyDays: "0" }).error, /1 to 90/);
  assert.match(N.addIncident(c, { on: "x" }).error, /Incident date/);
  assert.match(N.addIncident(c, { on: "2026-01-01" }).error, /what happened/);
  assert.match(N.addDamage(c, {}).error, /Name/);
  assert.match(N.addDamage(c, { label: "Roof", amount: "-5" }).error, /above 0/);
});

test("time limit from Limitations, reply date, totals", () => {
  const c = {};
  N.set(c, { state: "GA", kind: "tree", damageOn: "2026-05-01", demandSentOn: "2026-06-01", replyDays: "10" });
  assert.deepEqual(N.limit(c), { by: "2030-05-01", years: 4, cite: "O.C.G.A. § 9-3-30", from: "2026-05-01" });
  assert.deepEqual(N.dates(c), { replyBy: "2026-06-11", limitBy: "2030-05-01" });
  N.set(c, { state: "US" });
  assert.equal(N.limit(c).by, "");
  N.addDamage(c, { label: "Roof", amount: "3,200" });
  N.addDamage(c, { label: "Fence", amount: "800.50" });
  assert.equal(N.total(c), 400050);
});

test("warnings by kind", () => {
  const c = {};
  N.set(c, { state: "TX", kind: "noise", startedOn: "2026-01-10", hoa: "yes", ordinance: "quiet hours 10pm–7am", demandSentOn: "2026-02-01" });
  N.addIncident(c, { on: "2026-01-12", time: "23:30", what: "Loud music", proof: "video" });
  let w = N.warnings(c, { today: "2026-03-01" }).join(" | ");
  assert.match(w, /quiet hours/);
  assert.match(w, /log of each time[\s\S]*1 so far/);
  assert.match(w, /HOA dispute tool/);
  assert.match(w, /14 days to reply to your demand ended February 15, 2026/);
  assert.match(w, /2 years from January 10, 2026[\s\S]*restart the clock/);
  N.set(c, { kind: "fence", survey: "no" });
  N.addDamage(c, { label: "Fence", amount: "900" });
  w = N.warnings(c, { today: "2026-03-01" }).join(" | ");
  assert.match(w, /no survey yet/);
  assert.match(w, /where each amount comes from/);
  assert.match(w, /two written repair estimates/);
});

test("drafts, deadlines and case kind", () => {
  const c = {};
  N.set(c, { state: "NC", kind: "water", neighbor: "Sam <Lee>", neighborAddress: "12 Oak St", description: "runoff from the new driveway floods my yard", startedOn: "2099-01-01", damageOn: "2099-02-01", demandSentOn: "2099-03-01" });
  N.addDamage(c, { label: "Regrading", amount: "1500", source: "ABC Landscaping estimate" });
  N.addIncident(c, { on: "2099-02-01", what: "Yard flooded after rain", proof: "photos" });
  assert.match(N.letterHtml(c, { name: "Pat" }), /Sam &lt;Lee&gt;[\s\S]*water or drainage: runoff[\s\S]*\$1,500\.00[\s\S]*Pat/);
  assert.match(N.demandHtml(c), /Regrading: \$1,500\.00 \(ABC Landscaping estimate\)[\s\S]*within 14 days/);
  assert.match(N.mediationHtml(c), /demand on March 1, 2099/);
  assert.match(N.smallClaimsOutlineHtml(c), /Yard flooded after rain \(photos\)[\s\S]*N\.C\. Gen\. Stat\. § 1-52[\s\S]*Information, not legal advice/);
  const e = DeadlineRules.list(c, { now: new Date("2099-03-02T12:00:00Z") }).filter(x => x.kind === "neighbor");
  assert.deepEqual(e.map(x => x.id).sort(), ["nd-limit", "nd-reply"]);
  assert.equal(e.find(x => x.id === "nd-limit").due, "2102-02-01");
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "My neighbor built a fence over the property line" } }).id, "neighbor");
});
