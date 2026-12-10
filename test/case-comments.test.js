// Comments and @mentions (issue #202)
const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/case-comments");
const Digest = require("../modules/deadline-digest");

test("threads attach to items by a lasting id, and count open ones", () => {
  const fact = { date: "2024-01-01", event: "Lease signed" };
  const data = { timeline: [fact], comments: [] };
  const t = C.start(data, { kind: "timeline", item: fact, label: "Fact, 2024-01-01", author: "a@x.test", text: "Need the signed copy" });
  assert.ok(fact.id);
  assert.strictEqual(C.openCount(data, "timeline", fact), 1);
  C.reply(data, t.id, { author: "b@x.test", text: "Got it" });
  assert.strictEqual(C.threadsFor(data, "timeline", fact)[0].messages.length, 2);
  C.resolve(data, t.id, { by: "a@x.test" });
  assert.strictEqual(C.openCount(data, "timeline", fact), 0);
  C.reply(data, t.id, { author: "a@x.test", text: "Reopening" });
  assert.strictEqual(C.openCount(data, "timeline", fact), 1);
});

test("@mentions are read from the text and listed for that person until resolved", () => {
  assert.deepStrictEqual(C.mentionsOf("@Pat@Firm.test can you get the certified copy? cc @lee@firm.test."), ["pat@firm.test", "lee@firm.test"]);
  const ex = { label: "Exhibit 1" };
  const data = {};
  const t = C.start(data, { kind: "exhibits", item: ex, label: "Exhibit 1", page: 2, author: "a@x.test", text: "@pat@firm.test certified copy?" });
  assert.ok(ex.uid);
  assert.strictEqual(C.placeOf(t), "Exhibit 1, page 2");
  assert.strictEqual(C.mentionsFor(data, "PAT@firm.test").length, 1);
  assert.strictEqual(C.mentionsFor(data, "a@x.test").length, 0);
  C.resolve(data, t.id);
  assert.strictEqual(C.mentionsFor(data, "pat@firm.test").length, 0);
});

test("the email digest lists open mentions of the recipient", () => {
  const ex = { label: "Exhibit 1" };
  const data = { caseInfo: { title: "Smith v. Jones" } };
  C.start(data, { kind: "exhibits", item: ex, label: "Exhibit 1", author: "a@x.test", text: "@pat@firm.test certified copy?", at: "2026-12-01T10:00:00Z" });
  const digest = Digest.build(data, { now: new Date("2026-12-02T12:00:00Z"), me: "pat@firm.test" });
  assert.strictEqual(digest.mentions.length, 1);
  const mail = Digest.email([{ caseData: data, digest }]);
  assert.match(mail.text, /Mentions of you/);
  assert.match(mail.text, /a@x\.test on Exhibit 1: @pat@firm\.test certified copy\?/);
});
