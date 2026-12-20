const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/text-screenshots");

test("times, dates and thread headers", () => {
  assert.strictEqual(T.hm("9:15 PM"), "21:15");
  assert.strictEqual(T.hm("12:05 am"), "00:05");
  assert.strictEqual(T.hm("25:00"), "");
  assert.strictEqual(T.day("3/2/26"), "2026-03-02");
  assert.strictEqual(T.day("Mon, Mar 2", { year: 2026 }), "2026-03-02");
  assert.strictEqual(T.day("Mar 2"), "");
  assert.deepStrictEqual(T.header("Today 9:15 PM", { shotDate: "2026-03-04" }), { date: "2026-03-04", time: "21:15" });
  assert.deepStrictEqual(T.header("Yesterday 8:00 AM", { shotDate: "2026-03-04" }), { date: "2026-03-03", time: "08:00" });
  // 2026-03-04 is a Wednesday; "Monday" is two days before
  assert.deepStrictEqual(T.header("Monday 7:30 PM", { shotDate: "2026-03-04" }), { date: "2026-03-02", time: "19:30" });
  assert.deepStrictEqual(T.header("Mon, Mar 2 at 9:15 PM", { year: 2026 }), { date: "2026-03-02", time: "21:15" });
  assert.strictEqual(T.header("I'll be there at 9:15 PM tomorrow with the check, okay?"), null);
});

test("OCR text: headers set dates, chrome is dropped, sides left for the person", () => {
  const ocr = "9:41\nLTE\nLandlord\niMessage\nMon, Mar 2 at 9:15 PM\nThe heater is out again\nand it's 50 degrees in here.\nI'll send someone Friday\nDelivered\nTue, Mar 3 at 8:02 AM\nNobody came.";
  const r = T.readText(ocr, { year: 2026 });
  assert.deepStrictEqual(r, [
    { side: "?", date: "2026-03-02", time: "21:15", text: "Landlord" },
    { side: "?", date: "2026-03-02", time: "21:15", text: "The heater is out again and it's 50 degrees in here." },
    { side: "?", date: "2026-03-02", time: "21:15", text: "I'll send someone Friday" },
    { side: "?", date: "2026-03-03", time: "08:02", text: "Nobody came." }
  ].map((m, i) => (i === 0 ? { ...m, date: "", time: "" } : m)));
});

test("model replies: sides kept, headers carry down", () => {
  const r = T.fromModel({ contact: "Landlord", messages: [
    { side: "me", date: "Mon, Mar 2", time: "9:15 PM", text: "The heater is out again" },
    { side: "them", text: "I'll send someone Friday" },
    { side: "x", date: "Today", time: "8:02 AM", text: "Nobody came." },
    { side: "me", text: "" }] }, { shotDate: "2026-03-06" });
  assert.strictEqual(r.contact, "Landlord");
  assert.deepStrictEqual(r.messages, [
    { side: "me", date: "2026-03-02", time: "21:15", text: "The heater is out again" },
    { side: "them", date: "2026-03-02", time: "", text: "I'll send someone Friday" },
    { side: "?", date: "2026-03-06", time: "08:02", text: "Nobody came." }]);
  assert.match(T.messages("x")[0].content, /Copy each message's text exactly/);
});

test("overlapping screenshots are joined; a gap is pointed out; confirm needs sides and dates", () => {
  const c = {};
  const t = T.addThread(c, { contact: "Landlord", exhibitUids: ["a", "b", "c"] }).thread;
  assert.match(T.addThread(c, { exhibitUids: ["a"] }).error, /already/);
  const m = (side, text, date = "") => ({ side, date, time: "", text });
  T.setShot(c, t.id, "a", { readBy: "model", date: "2026-03-02", messages: [m("me", "The heater is out again"), m("them", "I'll send someone Friday to look at it"), m("me", "Thank you")] });
  T.setShot(c, t.id, "b", { readBy: "model", messages: [m("them", "I'll send someone Friday to look at it"), m("me", "Thank you"), m("me", "Nobody came today", "2026-03-06")] });
  T.setShot(c, t.id, "c", { readBy: "text", messages: [m("?", "Still no heat, it has been two weeks", "2026-03-16")] });
  const j = T.joined(t);
  assert.deepStrictEqual(j.messages.map(x => [x.text, x.date, x.shot]), [
    ["The heater is out again", "2026-03-02", 0], ["I'll send someone Friday to look at it", "2026-03-02", 0], ["Thank you", "2026-03-02", 0],
    ["Nobody came today", "2026-03-06", 1], ["Still no heat, it has been two weeks", "2026-03-16", 2]]);
  assert.deepStrictEqual(j.joins, [{ after: 0, overlap: 2 }]);
  assert.deepStrictEqual(j.gaps, [{ after: 1, before: 2 }]);
  assert.match(T.confirmShot(c, t.id, "c").error, /who sent/);
  T.setShot(c, t.id, "c", { readBy: "person", messages: [m("me", "Still no heat, it has been two weeks", "2026-03-16")] });
  for (const u of ["a", "b", "c"]) assert.strictEqual(T.confirmShot(c, t.id, u).shot.status, "confirmed");
  // A re-read doesn't overwrite a confirmed screenshot
  assert.ok(T.setShot(c, t.id, "a", { readBy: "model", messages: [m("me", "x")] }).kept);
  const pages = T.pages(t, { shotLabel: u => ({ a: "Ex. 1", b: "Ex. 2", c: "Ex. 3" })[u] });
  assert.strictEqual(pages.length, 3);
  assert.match(pages[0].text, /^2026-03-02 · Text messages with Landlord \(from screenshots\) · messages 1–3\n#1  Me: The heater is out again  \(Ex\. 1\)/);
  assert.match(pages[1].text, /#4  Me: Nobody came today  \(Ex\. 2\)/);
  assert.match(pages[2].text, /1 place where screenshots don't overlap/);
  assert.ok(T.moveShot(c, t.id, "c", -1));
  assert.deepStrictEqual(t.shots.map(x => x.exhibitUid), ["a", "c", "b"]);
  assert.strictEqual(T.conversation(t).messages[0].sender, "Me");
});

test("a single short repeated word isn't taken as an overlap", () => {
  assert.strictEqual(T.overlap([{ side: "me", text: "ok" }], [{ side: "me", text: "ok" }, { side: "them", text: "see you" }]), 0);
  assert.strictEqual(T.overlap([{ side: "me", text: "See you at the courthouse" }], [{ side: "?", text: "see you at the courthouse!" }]), 1);
});

test("looks like a screenshot", () => {
  assert.ok(T.looksLikeShot({ name: "Screenshot_20260302.png", pages: [{ imageBase64: "data:image/png;base64,x" }] }));
  assert.ok(!T.looksLikeShot({ name: "Screenshot.png", pages: [{ rawText: "no image" }] }));
  assert.ok(T.looksLikeShot({ name: "photo.png", pages: [{ imageBase64: "data:image/png;base64,x", rawText: "Today 9:15 PM\nhi\nDelivered" }] }));
});
