const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/app-notify");
const CalendarExport = require("../modules/calendar-export");

test("deadlines remind 7, 3 and 1 days before, once each", () => {
  const orig = CalendarExport.events;
  CalendarExport.events = () => [{ uid: "a", date: "2026-01-10", title: "Response to RFP 1 due" }, { uid: "b", date: "2026-02-10", title: "Far away" }, { uid: "c", date: "2026-01-01", title: "Past" }];
  try {
    let sent = [];
    const at = d => { const r = N.due({}, { now: new Date(`${d}T12:00:00Z`), sent }); sent = sent.concat(r.map(x => x.key)); return r; };
    assert.equal(at("2026-01-02")[0]?.title, undefined);       // 8 days out
    assert.equal(at("2026-01-03")[0].title, "Due in 7 days");
    assert.equal(at("2026-01-04").length, 0);                  // 6 days: already reminded for 7
    assert.equal(at("2026-01-08")[0].title, "Due in 2 days");  // missed the 3-day mark: the nearest one
    assert.equal(at("2026-01-09")[0].title, "Due tomorrow");
    assert.equal(at("2026-01-10").length, 0);
  } finally { CalendarExport.events = orig; }
});

test("new docket entries notify once, reviewed ones never", () => {
  const cd = { docketWatch: { entries: [{ id: "d1", number: 12, text: "Order on motion" }, { id: "d2", text: "x", reviewed: true }] } };
  const first = N.due(cd, { now: new Date("2026-01-01") });
  assert.deepEqual(first.map(x => x.key), ["docket:d1"]);
  assert.equal(N.due(cd, { now: new Date("2026-01-01"), sent: ["docket:d1"] }).length, 0);
});

test("on a US evening, a deadline tomorrow says tomorrow (the day is this computer's, not UTC's)", () => {
  const { execFileSync } = require("node:child_process");
  const script = `const C = require("./modules/calendar-export"); C.events = () => [{ uid: "a", date: "2026-01-10", title: "Due" }];
    const N = require("./modules/app-notify"); process.stdout.write(N.due({}, { now: new Date(2026, 0, 9, 21, 30) })[0].title);`;
  const out = execFileSync(process.execPath, ["-e", script], { cwd: require("node:path").join(__dirname, ".."), env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.equal(out, "Due tomorrow");
});
