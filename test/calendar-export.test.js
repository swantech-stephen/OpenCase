const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/calendar-export");

const NOW = new Date("2026-06-01T12:00:00Z");
const rog = (text, servedOn) => ({ id: text, text, servedBy: "DEFENDANT", status: "Pending", response: "", servedOn });
const makeCase = (over = {}) => ({
  partyRole: "PLAINTIFF", caseInfo: { plaintiff: "Jack", defendant: "Giant", caseNumber: "26-A-123" },
  documents: [], timeline: [], counts: [], interrogatories: [], documentRequests: [], ...over,
});
const events = ics => ics.split("BEGIN:VEVENT").slice(1).map(block => Object.fromEntries(
  block.split("BEGIN:VALARM")[0].replace(/\r\n /g, "").split("\r\n").filter(l => l.includes(":")).map(l => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)])));

test("response deadlines become all-day events, one per kind and due date, with the court-day move explained", () => {
  const data = makeCase({ interrogatories: [rog("a", "2026-06-04"), rog("b", "2026-06-04"), rog("c", "2026-05-25")] });
  const { ics, count, responses } = C.buildIcs(data, { now: NOW, appUrl: "https://opencase.example/" });
  assert.equal(count, 2);
  assert.equal(responses, 2);
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  const [first, second] = events(ics);
  assert.equal(first.SUMMARY, "Response due: 1 interrogatory");
  assert.equal(first["DTSTART;VALUE=DATE"], "20260624");
  assert.equal(first["DTEND;VALUE=DATE"], "20260625");
  assert.equal(second.SUMMARY, "Response due: 2 interrogatories");
  assert.equal(second["DTSTART;VALUE=DATE"], "20260706"); // July 4, 2026 is a Saturday
  assert.match(second.DESCRIPTION, /moved from 2026-07-04 \(a Saturday\)/);
  assert.match(second.DESCRIPTION, /Open the case in SuperSuit: https:\/\/opencase\.example\//);
  assert.equal(second.URL, "https://opencase.example/");
  assert.equal(second.UID, "opencase-26-a-123-response-interrogatories-2026-07-06@opencase");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test("clerk calendar events keep their time and location; UIDs stay the same between exports", () => {
  const data = makeCase({ clerkCalendarEvents: [
    { title: "Hearing on motion, room 3; bring exhibits", date: "2026-07-15", time: "09:30", type: "Hearing", notes: "Calendar call", location: "Cobb County Courthouse", sourceDocName: "notice.pdf", sourcePage: 1 },
    { title: "Bad date", date: "July 15", type: "Hearing" },
  ] });
  const a = C.buildIcs(data, { now: NOW });
  const b = C.buildIcs(data, { now: new Date("2026-06-02T12:00:00Z") });
  const [ea] = events(a.ics);
  const [eb] = events(b.ics);
  assert.equal(a.clerk, 1);
  assert.equal(ea.DTSTART, "20260715T093000");
  assert.equal(ea.DURATION, "PT1H");
  const BS = String.fromCharCode(92); // a backslash
  assert.equal(ea.SUMMARY, `Hearing on motion${BS}, room 3${BS}; bring exhibits`);
  assert.equal(ea.LOCATION, "Cobb County Courthouse");
  assert.match(ea.DESCRIPTION, /From: notice\.pdf\\, page 1/);
  assert.equal(ea.UID, eb.UID);
  assert.ok(Number(eb.SEQUENCE) > Number(ea.SEQUENCE));
});

test("an empty case exports a calendar with no events", () => {
  const { ics, count } = C.buildIcs(makeCase(), { now: NOW });
  assert.equal(count, 0);
  assert.ok(!ics.includes("BEGIN:VEVENT"));
});

test("escapeText and fold follow RFC 5545", () => {
  const BS = String.fromCharCode(92);
  assert.equal(C.escapeText(`a,b;c${BS}d\ne`), `a${BS},b${BS};c${BS}${BS}d${BS}ne`);
  const folded = C.fold("X".repeat(200));
  assert.ok(folded.split("\r\n").every(l => l.length <= 75));
  assert.equal(folded.replace(/\r\n /g, ""), "X".repeat(200));
});

test("two clerk events alike in every part get different UIDs, so a calendar keeps both", () => {
  const ev = { title: "Hearing", date: "2026-03-02", type: "Hearing" };
  const { ics } = C.buildIcs({ caseInfo: { caseNo: "1" }, clerkCalendarEvents: [ev, { ...ev }] }, { now: new Date("2026-01-01T00:00:00Z") });
  const uids = ics.match(/^UID:.*$/gm);
  assert.equal(uids.length, 2);
  assert.notEqual(uids[0], uids[1]);
});

test("every other tracked deadline reaches the calendar once: our answer and a clerk deadline aren't listed twice (#1152)", () => {
  const data = makeCase({
    partyRole: "DEFENDANT",
    caseInfo: { plaintiff: "Jack", defendant: "Giant", caseNumber: "26-A-123", jurisdiction: "FL", complaintServedOn: "2026-05-20" },
    clerkCalendarEvents: [{ type: "Deadline", date: "2026-07-01", title: "Response brief due" }],
  });
  const { ics, deadlines, clerk } = C.buildIcs(data, { now: NOW });
  assert.equal(clerk, 1);
  assert.equal(deadlines, 1);
  const all = events(ics);
  const answer = all.find(e => e.SUMMARY === "Our answer to the complaint");
  assert.ok(answer, "the answer deadline is on the calendar");
  assert.match(answer.UID, /-rule-answer@opencase$/);
  assert.match(answer.DESCRIPTION, /Rule: /);
  assert.equal(all.filter(e => /Response brief due/.test(e.SUMMARY)).length, 1);
  // Filed: off the calendar
  assert.equal(C.buildIcs({ ...data, caseInfo: { ...data.caseInfo, answerFiled: true } }, { now: NOW }).deadlines, 0);
  // events() for the digest and reminders has it too
  assert.ok(C.events(data, { now: NOW }).some(e => e.uid === "rule-answer"));
});
