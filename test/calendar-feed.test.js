// Calendar on my phone (#1152): the live calendar link's routes (calendar-feed.js) on an in-memory database
// with a stand-in sign-in.
const test = require("node:test");
const assert = require("node:assert");
const express = require("express");
const sqlite3 = require("sqlite3");
const CalendarFeed = require("../modules/calendar-feed");

const CASE = {
  caseInfo: { plaintiff: "Pat Doe", defendant: "Acme LLC", caseNumber: "26-CV-1" },
  clerkCalendarEvents: [{ id: "H1", date: "2027-03-04", time: "09:30", title: "Motion hearing", type: "Hearing", location: "Courtroom 4B" }]
};

async function server() {
  const db = new sqlite3.Database(":memory:");
  // Statements run in order: the tables the module makes when it is mounted are there before the first request (#1408)
  db.serialize();
  const dbRun = (sql, p) => new Promise((res, rej) => db.run(sql, p, e => (e ? rej(e) : res())));
  const dbGet = (sql, p) => new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r))));
  const app = express();
  let allowed = true, caseData = CASE;
  const requireAuth = (req, res, next) => { req.user = { id: 7 }; next(); };
  const caseTarget = (req, res, next) => { req.caseOwnerId = 7; next(); };
  CalendarFeed.mount(app, { db, dbRun, dbGet, requireAuth, caseTarget, loadCase: async () => caseData, canRead: async () => allowed,
    feedBase: () => ({ base: "http://192.168.1.5:3000", reachable: true }) });
  await new Promise(r => db.run("SELECT 1", r));
  const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, close: () => { srv.close(); db.close(); }, deny: () => { allowed = false; }, setCase: c => { caseData = c; } };
}

test("make a link, the calendar fetches the case's dates, a new link ends the old, off ends it", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    assert.deepStrictEqual((await j("/api/calendar/feed")).body, { on: false });
    const made = (await j("/api/calendar/feed", { method: "POST" })).body;
    assert.strictEqual(made.on, true);
    assert.match(made.url, /^http:\/\/192\.168\.1\.5:3000\/cal\/[0-9a-f]{40}\.ics$/);
    assert.strictEqual(made.webcal, made.url.replace("http:", "webcal:"));
    assert.strictEqual(made.lastUsed, null);

    const path = new URL(made.url).pathname;
    const r = await fetch(s.base + path);
    assert.strictEqual(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/calendar/);
    const ics = await r.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /SUMMARY:Motion hearing/);
    assert.match(ics, /DTSTART:20270304T093000/);
    assert.match(ics, /X-WR-CALNAME:SuperSuit: Pat Doe v. Acme LLC/);
    assert.ok((await fetch(s.base + path.replace(/\.ics$/, ""))).ok, "works without .ics too");
    await new Promise(r => setTimeout(r, 20));
    assert.ok((await j("/api/calendar/feed")).body.lastUsed, "the fetch is recorded");

    // The calendar sees a new date on its next check
    s.setCase({ ...CASE, clerkCalendarEvents: [...CASE.clerkCalendarEvents, { id: "H2", date: "2027-05-01", title: "Pretrial conference", type: "Hearing" }] });
    assert.match(await (await fetch(s.base + path)).text(), /SUMMARY:Pretrial conference/);

    const again = (await j("/api/calendar/feed", { method: "POST" })).body;
    assert.notStrictEqual(again.url, made.url);
    assert.strictEqual((await fetch(s.base + path)).status, 404, "a new link ends the old one");
    const path2 = new URL(again.url).pathname;
    assert.strictEqual((await fetch(s.base + path2)).status, 200);

    assert.deepStrictEqual((await j("/api/calendar/feed", { method: "DELETE" })).body, { on: false });
    assert.strictEqual((await fetch(s.base + path2)).status, 404);
  } finally { s.close(); }
});

test("a link stops working when the person loses access, and bad tokens get the same answer", async () => {
  const s = await server();
  try {
    const made = await (await fetch(s.base + "/api/calendar/feed", { method: "POST" })).json();
    const path = new URL(made.url).pathname;
    s.deny();
    const r = await fetch(s.base + path);
    assert.strictEqual(r.status, 404);
    assert.match(await r.text(), /turned off/);
    assert.strictEqual((await fetch(s.base + "/cal/nothex.ics")).status, 404);
    assert.strictEqual((await fetch(s.base + "/cal/" + "a".repeat(40) + ".ics")).status, 404);
    assert.ok(CalendarFeed.validToken("a".repeat(40)));
    assert.ok(!CalendarFeed.validToken("A".repeat(40)));
  } finally { s.close(); }
});
