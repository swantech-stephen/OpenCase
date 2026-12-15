const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const J = require("../modules/incident-journal");
const sha = e => crypto.createHash("sha256").update(J.canonical(e)).digest("hex");
const now = new Date("2026-03-02T15:00:00Z");

test("an entry is added with an id, the time it happened and when it was recorded", () => {
  const c = {};
  const { entry } = J.add(c, { text: " He came to the door and shouted. ", where: "Home", who: "Ann Lee, Bob Ray", at: "2026-03-01T20:15", exhibits: ["ex-a"] }, { now, source: "phone" });
  assert.equal(entry.id, "J1");
  assert.equal(entry.text, "He came to the door and shouted.");
  assert.deepEqual(entry.who, ["Ann Lee", "Bob Ray"]);
  assert.equal(entry.at, "2026-03-01T20:15");
  assert.equal(entry.recordedAt, now.toISOString());
  assert.equal(entry.source, "phone");
  assert.equal(J.add(c, { text: "Next" }, { now }).entry.id, "J2");
  assert.match(J.add(c, { text: "  " }).error, /what happened/);
});

test("an edit keeps the earlier version and its fingerprint; an unchanged save is not an edit", () => {
  const c = {};
  const { entry } = J.add(c, { text: "First account", at: "2026-03-01T10:00" }, { now });
  entry.sha256 = sha(entry);
  const first = entry.sha256;
  assert.equal(J.edit(c, "J1", { text: "First account" }).unchanged, true);
  J.edit(c, "j1", { text: "Corrected account" }, { now: new Date("2026-03-05T09:00:00Z") });
  entry.sha256 = sha(entry);
  assert.equal(entry.history.length, 1);
  assert.equal(entry.history[0].sha256, first);
  assert.equal(entry.history[0].before.text, "First account");
  assert.notEqual(entry.sha256, first);
  assert.equal(J.check(entry, sha(entry)).state, "edited");
  entry.text = "Quietly changed";
  assert.equal(J.check(entry, sha(entry)).state, "changed");
});

test("filter by date range and person, oldest first", () => {
  const c = {};
  J.add(c, { text: "B", at: "2026-02-10T09:00", who: "Ann Lee" }, { now });
  J.add(c, { text: "A", at: "2026-01-05T09:00", who: "Bob" }, { now });
  J.add(c, { text: "C mentions Ann", at: "2026-03-01T09:00" }, { now });
  assert.deepEqual(J.filter(c).map(e => e.text), ["A", "B", "C mentions Ann"]);
  assert.deepEqual(J.filter(c, { from: "2026-02-01" }).map(e => e.text), ["B", "C mentions Ann"]);
  assert.deepEqual(J.filter(c, { to: "2026-02-10" }).map(e => e.text), ["A", "B"]);
  assert.deepEqual(J.filter(c, { person: "ann" }).map(e => e.text), ["B", "C mentions Ann"]);
});

test("an entry becomes a chronology event citing its attachments by their current exhibit numbers", () => {
  const c = {};
  const { entry } = J.add(c, { text: "Shouting at the door", where: "Home", who: ["Ann"], at: "2026-03-01T20:15", exhibits: ["ex-a", "ex-gone"] }, { now });
  const ev = J.toEvent(entry, uid => ({ "ex-a": "Exhibit 4" })[uid]);
  assert.equal(ev.date, "2026-03-01");
  assert.equal(ev.journal, "J1");
  assert.match(ev.event, /^Shouting at the door \(at Home; present: Ann\) \[Journal J1, recorded 2026-03-02 15:00 UTC\] #\[Exhibit 4\]$/);
});

test("the printable log lists each entry, its fingerprint and its edits, escaped", () => {
  const c = { caseInfo: { plaintiff: "Ann", defendant: "Bob", caseNumber: "25-1" } };
  const { entry } = J.add(c, { text: "<b>x</b>", at: "2026-03-01T20:15" }, { now });
  entry.sha256 = "a".repeat(64);
  J.edit(c, "J1", { text: "<b>y</b>" }, { now });
  const html = J.logHtml(c, J.filter(c), { from: "2026-03-01" });
  assert.match(html, /Ann v\. Bob, 25-1/);
  assert.match(html, /&lt;b&gt;y&lt;\/b&gt;/);
  assert.match(html, /aaaaaaaaaaaaaaaa…/);
  assert.match(html, /Edited:/);
  assert.match(html, /1 entry, 2026-03-01 to today/);
});

test("a time written with a space is stored like the rest, and an edit that clears the date keeps it", () => {
  const cd = {};
  const { entry } = J.add(cd, { at: "2026-03-05 14:22", text: "He came to the door." });
  assert.equal(entry.at, "2026-03-05T14:22");
  assert.equal(J.edit(cd, entry.id, { at: "", text: "He came to the door twice." }).entry.at, "2026-03-05T14:22");
  assert.match(J.toEvent(entry).event, /recorded \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\]/);
});
