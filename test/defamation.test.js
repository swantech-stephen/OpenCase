const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/defamation");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and a time limit per statement", () => {
  const c = {};
  assert.ok(D.set(c, { speakerKind: "robot" }).error);
  assert.ok(D.set(c, { state: "Georgia" }).error);
  assert.ok(D.addStatement(c, { where: "Facebook" }).error);
  assert.ok(D.addStatement(c, { words: "x", publishedOn: "yesterday" }).error);
  assert.ok(D.removeStatement(c, "nope").error);
  D.set(c, { state: "GA", speaker: "Jo Roe", speakerKind: "person" });
  D.addStatement(c, { words: "Pat steals from clients", publishedOn: "2099-03-01" });
  D.addStatement(c, { words: "Pat was fired for fraud", publishedOn: "2099-01-01", kind: "spoken" });
  const d = D.dates(c);
  assert.strictEqual(d.years, 1);
  assert.deepStrictEqual(d.rows.map(x => x.limitBy), ["2100-01-01", "2100-03-01"]);
  assert.strictEqual(d.firstLimit, "2100-01-01");
  assert.strictEqual(DeadlineRules.list(c, { now: "2099-04-01" }).filter(x => x.id.startsWith("dfm-limit-")).length, 2);
});

test("retraction rules depend on the state and who spoke", () => {
  const c = {};
  D.set(c, { state: "FL", speakerKind: "person" });
  assert.strictEqual(D.retractionRule(c), null);
  D.set(c, { speakerKind: "media", retractionSentOn: "2099-01-10" });
  assert.strictEqual(D.retractionRule(c).days, 5);
  assert.strictEqual(D.dates(c).retractionWaitUntil, "2099-01-15");
  assert.ok(D.deadlineEntries(c, { today: "2099-01-11" }).some(e => e.id === "dfm-retraction"));
  D.set(c, { state: "GA", speakerKind: "person" });
  assert.match(D.retractionRule(c).cite, /51-5-11/);
});

test("warnings and drafts", () => {
  const c = {};
  D.set(c, { state: "CA", speaker: "Jo Roe", harm: "lost two clients" });
  D.addStatement(c, { words: "Pat steals", url: "https://example.com/p/1", publishedOn: "2020-01-01", why: "Never took anything" });
  const w = D.warnings(c, { today: "2099-01-01" }).join(" ");
  assert.match(w, /past the 1-year limit/);
  assert.match(w, /425\.16/);
  assert.match(w, /Opinions/);
  assert.match(w, /Information, not legal advice/);
  assert.match(D.retractionHtml(c), /Pat steals/);
  assert.match(D.retractionHtml(c), /lost two clients/);
  assert.match(D.preserveHtml(c, { platform: "Facebook" }), /example\.com\/p\/1/);
  assert.match(D.timelineHtml(c), /Never took anything/);
});
