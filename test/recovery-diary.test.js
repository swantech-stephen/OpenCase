const test = require("node:test");
const assert = require("node:assert");
const RD = require("../modules/recovery-diary");
const CA = require("../modules/companion-apps");

test("add cleans the entry, numbers ids and refuses an empty day", () => {
  const c = {};
  assert.match(RD.add(c, { on: "" }).error, /day/);
  assert.match(RD.add(c, { on: "2026-03-01" }).error, /nothing/);
  const a = RD.add(c, { on: "2026-03-01", pain: "7", sleep: "5.3", missed: "yes", couldnt: " lift ", photos: ["ex-1", ""] }, { now: "2026-03-01T20:00:00Z" }).entry;
  assert.deepStrictEqual([a.id, a.pain, a.sleep, a.missed, a.couldnt, a.photos, a.source], ["RD1", 7, 5.5, true, "lift", ["ex-1"], "you"]);
  assert.strictEqual(RD.add(c, { on: "2026-03-02", pain: 11, note: "x" }).entry.pain, null);
  assert.strictEqual(RD.add(c, { on: "2026-03-03", pain: 0 }, { source: "phone" }).entry.source, "phone");
  assert.strictEqual(RD.list(c).map(e => e.id).join(), "RD1,RD2,RD3");
  assert.ok(RD.update(c, "RD2", { pain: 4 }).entry.pain === 4);
  assert.match(RD.update(c, "RD9", {}).error, /isn't/);
  assert.ok(RD.remove(c, "RD3") && !RD.remove(c, "RD3"));
});

test("summary compares the first and last week and counts gaps and missed days", () => {
  const c = {};
  const day = n => `2026-04-${String(n).padStart(2, "0")}`;
  [1, 2, 3, 5, 6].forEach(n => RD.add(c, { on: day(n), pain: 8, missed: n < 3, sleep: 4 }));
  [20, 21, 22].forEach(n => RD.add(c, { on: day(n), pain: 3, sleep: 7, help: n === 20 ? "sister drove me" : "" }));
  RD.add(c, { on: day(22), pain: 5 }); // two entries on one day: the higher pain counts
  const s = RD.summary(c);
  assert.strictEqual(s.days, 8);
  assert.strictEqual(s.entries, 9);
  assert.strictEqual(s.gaps, 22 - 8);
  assert.strictEqual(s.worstPain, 8);
  assert.strictEqual(s.firstWeekPain, 8);
  assert.strictEqual(s.lastWeekPain, Math.round(((3 + 3 + 5) / 3) * 10) / 10);
  assert.strictEqual(s.missedDays, 2);
  assert.strictEqual(s.helpDays, 1);
  const lines = RD.summaryLines(c).join(" ");
  assert.match(lines, /8 days written down/);
  assert.match(lines, /first week averaged 8 of 10/);
  assert.doesNotMatch(lines, /worth|\$|value/i);
  assert.match(RD.chartSvg(c), /<polyline/);
  assert.match(RD.printHtml(c, { labelOf: () => "Exhibit 1" }), /sister drove me/);
  assert.deepStrictEqual(RD.summaryLines({}), []);
  assert.strictEqual(RD.chartSvg({}), "");
});

test("printHtml escapes what was written", () => {
  const c = {};
  RD.add(c, { on: "2026-05-01", note: "<script>x</script>" });
  assert.doesNotMatch(RD.printHtml(c), /<script>/);
});

test("the Recovery diary phone app: its item and its inbox line", () => {
  const app = CA.find("diary");
  assert.ok(app && app.kinds.includes("diary"));
  const out = CA.cleanItem("diary", { kind: "diary", title: "Recovery diary, 2026-05-02", text: "rough night",
    meta: { on: "2026-05-02", pain: "6", sleep: "4.5", missed: "yes", couldnt: "drive", help: "", care: "PT", junk: "x" } }, []);
  assert.ok(out.item, out.error);
  assert.strictEqual(out.item.meta.junk, undefined);
  const line = CA.diaryLine(out.item);
  assert.match(line, /^2026-05-02: pain 6\/10, slept 4\.5 h, missed work or school\. Couldn't: drive Care: PT$/);
});

test("declaration cites every diary day and says only what the diary says (#1167)", () => {
  const c = { recovery_diary: [] };
  for (let i = 1; i <= 10; i++) {
    const on = `2026-03-${String(i).padStart(2, "0")}`;
    RD.add(c, { on, pain: 10 - i % 5, sleep: 5, missed: i < 3, couldnt: i === 2 ? "lift my son" : "", help: i === 3 ? "wife drove me" : "", care: i === 4 ? "PT" : "" }, { now: new Date(`${on}T20:00:00Z`) });
  }
  RD.add(c, { on: "2026-03-20", pain: 2 }, { now: new Date("2026-03-20T20:00:00Z") });
  const d = RD.declaration(c, { name: "Pat Doe", to: "2026-03-10" });
  const all = d.paragraphs.map(p => p.text).join("\n");
  assert.match(all, /My name is Pat Doe/);
  assert.match(all, /on the day or the day after/);
  assert.match(all, /Diary: Mar 1, 2026 to Mar 10, 2026\./);
  assert.match(all, /"lift my son" \(Diary: Mar 2, 2026\.\)/);
  assert.match(all, /missed work or school on 2 days: Mar 1, 2026; Mar 2, 2026\./);
  assert.doesNotMatch(all, /Mar 20|because of|worth|\$/);
  assert.equal(d.paragraphs.filter(p => /\(Diary:.*\(Diary:/.test(p.text)).length, 0);
  // Only the parts asked for
  const only = RD.declaration(c, { parts: ["help"], to: "2026-03-10" });
  assert.doesNotMatch(only.paragraphs.map(p => p.text).join(" "), /pain|slept/);
  // An entry written long after the day drops the "on the day" claim
  RD.add(c, { on: "2026-03-11", pain: 5 }, { now: new Date("2026-04-30T20:00:00Z") });
  assert.doesNotMatch(RD.declaration(c, { to: "2026-03-11" }).paragraphs[1].text, /on the day or the day after/);
  assert.ok(RD.declaration(c, { from: "2027-01-01" }).error);
});
