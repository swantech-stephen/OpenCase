// Call notes (#1179): phone calls in Correspondence with their time, length, number and promises; the calendar
// shows a promise on its day; the inbox line.
const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/correspondence");
const Cal = require("../modules/calendar-export");
const CA = require("../modules/companion-apps");

test("calls keep their time, length, number and promise; past-due promises are listed", () => {
  const c = {};
  C.add(c, { date: "2026-03-02", type: "received", method: "Phone call", with: "Dana, Acme Insurance", summary: "Said the check was mailed.", time: "14:05", minutes: "12", phone: "(555) 010-2233",
    promised: "Send the tracking number", followUp: "2026-03-05", source: "phone", loggedAt: "2026-03-02T14:20:00", photos: ["u1"] });
  C.add(c, { date: "2026-03-09", type: "sent", method: "Phone call", with: "Landlord", summary: "Asked about the heat." });
  C.add(c, { date: "2026-03-10", type: "sent", method: "Letter", with: "Dana, Acme Insurance", summary: "Demand letter." });
  const e = c.correspondence[0];
  assert.deepStrictEqual([e.time, e.minutes, e.phone, e.promised, e.source], ["14:05", 12, "(555) 010-2233", "Send the tracking number", "phone"]);
  assert.strictEqual(C.calls(c).length, 2);
  assert.deepStrictEqual(C.calls(c, { with: "acme" }).map(x => x.date), ["2026-03-02"]);
  assert.deepStrictEqual(C.calls(c, { with: "010-2233" }).map(x => x.date), ["2026-03-02"]);
  assert.deepStrictEqual(C.calls(c, { from: "2026-03-05" }).map(x => x.with), ["Landlord"]);
  assert.deepStrictEqual(C.promisesDue(c, "2026-03-04"), []);
  assert.deepStrictEqual(C.promisesDue(c, "2026-03-08").map(p => p.overdueDays), [3]);
  const html = C.callsHtml(C.calls(c), { exhibitName: u => (u === "u1" ? "Exhibit 2" : "") });
  assert.match(html, /They called/);
  assert.match(html, /about 12 min/);
  assert.match(html, /Notes written on a phone at 2026-03-02 14:20/);
  assert.match(html, /Send the tracking number \(by 2026-03-05\)/);
  assert.match(html, /Exhibit 2/);
  C.update(c, e.id, { summary: "Edited" });
  assert.strictEqual(c.correspondence[0].promised, "Send the tracking number", "editing keeps the call's fields");
});

test("a promise is on the calendar on its day; the inbox line", () => {
  const c = { correspondence: [{ id: "corr-1", date: "2026-03-02", time: "14:05", method: "Phone call", with: "Dana", promised: "Send the tracking number", followUp: "2026-03-05" }] };
  const ev = Cal.events(c, { now: new Date("2026-03-01T12:00:00Z") }).filter(x => /^promise-/.test(x.uid));
  assert.strictEqual(ev.length, 1);
  assert.strictEqual(ev[0].date, "2026-03-05");
  assert.match(ev[0].description, /Dana promised: Send the tracking number/);
  assert.strictEqual(Cal.buildIcs(c, { now: new Date("2026-03-01T12:00:00Z") }).promises, 1);
  assert.strictEqual(CA.callLine({ meta: { on: "2026-03-02", time: "14:05", direction: "they", with: "Dana", minutes: "12", promised: "Tracking number", promisedBy: "2026-03-05" } }),
    "2026-03-02 14:05: Dana called me, about 12 min. Promised: Tracking number by 2026-03-05");
  assert.ok(CA.find("calls") && CA.scripts().includes("companion-calls.js"));
});
