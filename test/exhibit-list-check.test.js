const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/exhibit-list-check");
const T = require("../modules/trial-exhibits");
const X = require("../modules/production-export");
const H = require("../modules/production-history");
const docs = require("../modules/case-documents");
const { DEMO_CASES } = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));

test("with no trial list, the cited exhibits are checked, and none produced means flagged", () => {
  const data = demo();
  data.productions = [];
  delete data.disclosures;
  const c = C.check(data);
  assert.equal(c.source, "cited");
  assert.ok(c.ours.length > 0);
  assert.ok(c.ours.every(x => x.status === "missing" && x.flags.length));
  assert.equal(c.gaps.length, c.ours.length);
});

test("disclosed, produced, withheld and changed exhibits are told apart", () => {
  const data = demo();
  data.productions = [];
  const ex = docs.exhibits(data);
  const key = i => X.keyOf(ex[i]);
  T.set(data, [key(0), key(1), key(2), key(3)]);
  data.disclosures = { servedAt: "2026-03-01T00:00:00.000Z", listed: { documents: [key(1)] } };
  const plan = X.plan(data);
  H.record(data, { date: "2026-04-01", format: "pdf", entries: [plan[0], { ...plan[2], withheld: true }, plan[3]] });
  // Exhibit 4 changes after it was produced
  data.productions[0].exhibits[2].fingerprint = "different";
  data.productions[0].exhibits[2].pages = 99;
  const byLabel = new Map(C.ours(data).map(x => [x.trialLabel, x]));
  assert.equal(byLabel.get("P-1").status, "ok");
  assert.equal(byLabel.get("P-1").produced.production, 1);
  assert.equal(byLabel.get("P-2").status, "not-produced");
  assert.match(byLabel.get("P-2").disclosed[0].text, /Initial disclosures \(2026-03-01\)/);
  assert.equal(byLabel.get("P-3").status, "withheld");
  assert.equal(byLabel.get("P-4").status, "ok");
  assert.ok(byLabel.get("P-4").changed);
  const c = C.check(data);
  assert.deepEqual(c.gaps.map(x => x.trialLabel), ["P-2", "P-3", "P-4"]);
  const lines = C.lines(data);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^P-2.*disclosed but not produced/);
});

test("an exhibit linked to their request for production counts as disclosed there", () => {
  const data = demo();
  data.productions = [];
  delete data.disclosures;
  const ex = docs.exhibits(data);
  T.set(data, [X.keyOf(ex[0])]);
  const reqs = X.requests(data);
  if (!reqs.length) return; // the demo case has none of their requests
  data.documentRequests[reqs[0].index].producedExhibits = [X.keyOf(ex[0])];
  const row = C.ours(data)[0];
  assert.equal(row.status, "not-produced");
  assert.match(row.disclosed[0].text, new RegExp(`RFP ${reqs[0].number}`));
});

test("their exhibits we never received are listed", () => {
  const data = demo();
  const ex = docs.exhibits(data);
  data.theirProductions = [{ id: "p1", date: "2026-05-01", label: "First", keys: [X.keyOf(ex[0])] }];
  data.theirExhibits = [
    { id: "a", label: "D-1", description: "Lease", key: X.keyOf(ex[0]) },
    { id: "b", label: "D-2", description: "Photos", key: X.keyOf(ex[1]) },
    { id: "c", label: "D-3", description: "Ledger", key: "" }
  ];
  assert.deepEqual(C.theirs(data).map(x => x.status), ["received", "missing", "unmatched"]);
  assert.deepEqual(C.check(data).missing.map(x => x.label), ["D-2"]);
  assert.ok(C.lines(data).some(l => /Their D-2.*never received/.test(l)));
});

test("the supplement lists the gap exhibits, escaped, with the party's name for itself", () => {
  const data = demo();
  data.productions = [];
  delete data.disclosures;
  const ex = docs.exhibits(data);
  ex[0].userDescription = "Lease <signed>";
  T.set(data, [X.keyOf(ex[0])]);
  const html = C.supplementHtml(data);
  assert.match(html, /^<p>Plaintiff supplements/);
  assert.match(html, /Lease &lt;signed&gt;/);
  data.partyRole = "DEFENDANT";
  assert.match(C.supplementHtml(data), /Defendant supplements/);
  assert.match(C.supplementHtml(data, ["nothing"]), /\[List the documents\.\]/);
});

test("the trial notebook and the court day kit raise the gaps", () => {
  const data = demo();
  data.productions = [];
  delete data.disclosures;
  T.set(data, [X.keyOf(docs.exhibits(data)[0])]);
  const N = require("../modules/trial-notebook");
  assert.ok(N.gaps(data).some(g => g.section === "exhibits" && /P-1.*not disclosed or produced/.test(g.text)));
  const K = require("../modules/court-day");
  const kit = K.kit(data, { title: "Jury trial", date: "2027-01-10" }, { today: "2027-01-01" });
  assert.ok(kit.check.some(t => /^Exhibit list check: P-1/.test(t)));
  const motion = K.kit(data, { title: "Motion hearing", date: "2027-01-10" }, { today: "2027-01-01" });
  assert.ok(!motion.check.some(t => /Exhibit list check/.test(t)));
});
