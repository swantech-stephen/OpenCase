// Run with: npm test
// The date and deadline rules for clerk documents. No AI, no network.
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/clerk-dates");

const isos = (text) => D.findDates(text).map(d => d.iso);
const page = (text, n = 1) => ({ page: n, text });
const find = (result, predicate) => result.events.find(predicate);

test("findDates reads the common written formats", () => {
  assert.deepEqual(isos("on March 3, 2026"), ["2026-03-03"]);
  assert.deepEqual(isos("on Mar. 3, 2026"), ["2026-03-03"]);
  assert.deepEqual(isos("on Sept. 9 2026"), ["2026-09-09"]);
  assert.deepEqual(isos("September 14th, 2026"), ["2026-09-14"]);
  assert.deepEqual(isos("on 3 March 2026"), ["2026-03-03"]);
  assert.deepEqual(isos("this 14th day of September, 2026."), ["2026-09-14"]);
  assert.deepEqual(isos("the 1st day of October 2026"), ["2026-10-01"]);
  assert.deepEqual(isos("filed 9/14/2026"), ["2026-09-14"]);
  assert.deepEqual(isos("filed 09-14-26"), ["2026-09-14"]);
  assert.deepEqual(isos("filed 2026-09-14"), ["2026-09-14"]);
  assert.deepEqual(isos("filed 9.14.2026"), ["2026-09-14"]);
});

test("findDates skips impossible dates and doesn't read one date twice", () => {
  assert.deepEqual(isos("February 30, 2026"), []);
  assert.deepEqual(isos("13/45/2026"), []);
  assert.deepEqual(isos("Section 1.2.3 and case 26-A-05678"), []);
  assert.deepEqual(isos("March 3, 1850"), []);
  assert.deepEqual(isos("2026-09-14"), ["2026-09-14"]);
  assert.deepEqual(isos("Hearing on March 3, 2026, trial on April 7, 2026"), ["2026-03-03", "2026-04-07"]);
  assert.equal(D.findDates("on 9/14/2026").length, 1);
});

test("findTimes reads times of day", () => {
  const hh = (text) => D.findTimes(text).map(t => t.hhmm);
  assert.deepEqual(hh("at 9:30 a.m."), ["09:30"]);
  assert.deepEqual(hh("at 2 PM"), ["14:00"]);
  assert.deepEqual(hh("at 10:00 AM and 1:15 p.m."), ["10:00", "13:15"]);
  assert.deepEqual(hh("12:00 a.m."), ["00:00"]);
  assert.deepEqual(hh("12:30 p.m."), ["12:30"]);
  assert.deepEqual(hh("at noon"), ["12:00"]);
  assert.deepEqual(hh("Rule 5 Amended; 13 pm; 9:75 am"), []);
});

test("date arithmetic works across months and years", () => {
  assert.equal(D.addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(D.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(D.addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(D.addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(D.addMonths("2026-11-15", 3), "2027-02-15");
  assert.equal(D.weekday("2026-09-14"), 1);
  assert.equal(D.isIsoDate("2026-02-29"), false);
  assert.equal(D.isIsoDate("2028-02-29"), true);
  assert.equal(D.formatDate("2026-09-05"), "Sep 5, 2026");
  assert.equal(D.formatTime("14:30"), "2:30 PM");
  assert.equal(D.formatTime("00:05"), "12:05 AM");
});

test("federal holidays are found, including observed days", () => {
  assert.equal(D.holidayName("2026-11-26"), "Thanksgiving");
  assert.equal(D.holidayName("2026-05-25"), "Memorial Day");
  assert.equal(D.holidayName("2026-09-07"), "Labor Day");
  assert.equal(D.holidayName("2026-07-03"), "Independence Day");   // July 4, 2026 is a Saturday
  assert.equal(D.holidayName("2026-07-04"), "");
  assert.equal(D.holidayName("2027-12-24"), "Christmas Day");      // December 25, 2027 is a Saturday
  assert.equal(D.holidayName("2027-12-31"), "New Year's Day");     // January 1, 2028 is a Saturday
  assert.equal(D.holidayName("2026-03-10"), "");
});

test("rolling off a weekend or holiday goes forward, or back when counting from an event", () => {
  assert.deepEqual(D.rollToCourtDay("2026-10-03"), { date: "2026-10-05", rolled: true, from: "2026-10-03", reason: "a Saturday" });
  assert.equal(D.rollToCourtDay("2026-10-04").date, "2026-10-05");
  assert.equal(D.rollToCourtDay("2026-10-05").rolled, false);
  const labor = D.rollToCourtDay("2026-09-05");   // Saturday, then Labor Day Monday
  assert.equal(labor.date, "2026-09-08");
  assert.equal(D.rollToCourtDay("2026-10-11", -1).date, "2026-10-09");
  assert.equal(D.rollToCourtDay("2026-11-26").reason, "Thanksgiving");
});

test("computeDeadline counts days, weeks, months and court days", () => {
  assert.deepEqual(D.computeDeadline({ start: "2026-09-14", amount: 21 }), { date: "2026-10-05", counted: "2026-10-05", rolled: false, reason: "" });
  const sunday = D.computeDeadline({ start: "2026-09-14", amount: 20 });   // Oct 4 is a Sunday
  assert.equal(sunday.counted, "2026-10-04");
  assert.equal(sunday.date, "2026-10-05");
  assert.equal(sunday.rolled, true);
  assert.equal(D.computeDeadline({ start: "2026-11-02", amount: 24 }).date, "2026-11-27");   // Thanksgiving
  assert.equal(D.computeDeadline({ start: "2026-09-14", amount: 2, unit: "week" }).date, "2026-09-28");
  assert.equal(D.computeDeadline({ start: "2026-01-31", amount: 1, unit: "month" }).date, "2026-03-02");   // Feb 28 is a Saturday
  assert.equal(D.computeDeadline({ start: "2026-09-14", amount: 10, business: true }).date, "2026-09-28");
  assert.equal(D.computeDeadline({ start: "2026-09-04", amount: 5, business: true }).date, "2026-09-14");   // skips Labor Day
  assert.equal(D.computeDeadline({ start: "2026-10-20", amount: 14, direction: -1 }).date, "2026-10-06");
  assert.equal(D.computeDeadline({ start: "2026-10-19", amount: 8, direction: -1 }).date, "2026-10-09");   // Sunday moves back
  assert.equal(D.computeDeadline({ start: "nope", amount: 3 }), null);
});

test("wordsToNumber reads digits and number words", () => {
  assert.equal(D.wordsToNumber("21"), 21);
  assert.equal(D.wordsToNumber("Thirty"), 30);
  assert.equal(D.wordsToNumber("twenty-one"), 21);
  assert.equal(D.wordsToNumber("forty five"), 45);
  assert.equal(D.wordsToNumber("fourteen"), 14);
  assert.equal(D.wordsToNumber("several"), null);
});

// --- Whole documents -----------------------------------------------------------------------------

const NOTICE = "IN THE STATE COURT OF COBB COUNTY, STATE OF GEORGIA. Civil Action File No. 26-A-05678. NOTICE OF HEARING. "
  + "PLEASE TAKE NOTICE that Defendant's Motion to Dismiss will be heard before the Honorable Dana Whitfield on October 20, 2026 at 9:30 a.m. in Courtroom 3B, Cobb County Justice Center, 70 Haynes Street, Marietta, Georgia. "
  + "Responses to the motion shall be filed on or before October 6, 2026. "
  + "Filed in Office this 15th day of September, 2026. "
  + "CERTIFICATE OF SERVICE. I hereby certify that I served a copy of this notice by mail on September 16, 2026.";

test("a notice of hearing gives the hearing with time and place, the response deadline, and filing and service dates", () => {
  const result = D.extractFromPages([page(NOTICE)]);
  assert.equal(result.docType, "Notice of Hearing");

  const hearing = find(result, e => e.type === "Hearing");
  assert.equal(hearing.date, "2026-10-20");
  assert.equal(hearing.time, "09:30");
  assert.equal(hearing.location, "Courtroom 3B, Cobb County Justice Center");
  assert.equal(hearing.title, "Hearing on Motion to Dismiss");
  assert.match(hearing.quote, /will be heard before the Honorable Dana Whitfield/);
  assert.equal(hearing.page, 1);

  const response = find(result, e => e.type === "Deadline");
  assert.equal(response.date, "2026-10-06");
  assert.equal(response.title, "Responses to the motion due");
  assert.equal(response.computed, false);

  assert.equal(find(result, e => e.type === "Filing Date").date, "2026-09-15");
  assert.equal(find(result, e => e.type === "Service Date").date, "2026-09-16");
  assert.deepEqual(result.events.map(e => e.date), [...result.events.map(e => e.date)].sort());
});

const ORDER = "STATE COURT OF COBB COUNTY. SCHEDULING ORDER. "
  + "IT IS HEREBY ORDERED that Defendant shall file an answer within thirty (30) days after service of the Complaint. "
  + "The parties shall complete all discovery on or before March 31, 2027. "
  + "Dispositive motions shall be filed no later than April 30, 2027. "
  + "This case is set for jury trial on June 7, 2027 at 9:00 a.m. in Courtroom 4A. "
  + "A pretrial conference will be held on May 20, 2027 at 1:30 PM. "
  + "Plaintiff's expert disclosures are due 45 days before trial. "
  + "Responses shall be served within 14 days of the date of this order. "
  + "SO ORDERED this 3rd day of November, 2026.";

test("a scheduling order gives court dates, ordered deadlines and counted deadlines", () => {
  const result = D.extractFromPages([page(ORDER)]);
  assert.equal(result.docType, "Scheduling Order");

  const trial = find(result, e => e.type === "Trial");
  assert.deepEqual([trial.date, trial.time, trial.location, trial.title], ["2027-06-07", "09:00", "Courtroom 4A", "Jury trial"]);
  const pretrial = find(result, e => e.type === "Conference");
  assert.deepEqual([pretrial.date, pretrial.time, pretrial.location], ["2027-05-20", "13:30", ""]);

  const discovery = find(result, e => e.date === "2027-03-31");
  assert.equal(discovery.type, "Deadline");
  assert.match(discovery.notes, /Set by court order/);
  assert.equal(find(result, e => e.date === "2027-04-30").title, "Dispositive motions due");

  // 14 days from the order date, Nov 3, 2026
  const responses = find(result, e => e.title === "Responses due");
  assert.equal(responses.date, "2026-11-17");
  assert.equal(responses.computed, true);
  assert.match(responses.notes, /Counted 14 days after the order date \(Nov 3, 2026\) = Nov 17, 2026/);
  assert.match(responses.notes, /not legal advice/);

  // 45 days before the trial on June 7, 2027
  const disclosures = find(result, e => e.title === "Plaintiff's expert disclosures due");
  assert.equal(disclosures.date, "2027-04-23");
  assert.match(disclosures.notes, /before the trial/);

  // No service date anywhere, so the 30-day answer deadline can't be placed
  assert.equal(result.events.some(e => /answer/i.test(e.title)), false);
  assert.equal(result.unresolved.length, 1);
  assert.match(result.unresolved[0].phrase, /30\) days after service/);
});

test("a deadline counted from service uses the service date, and says when it moved off a weekend", () => {
  const text = "NOTICE. Served on September 14, 2026. Defendant shall file a response within 20 days of service.";
  const result = D.extractFromPages([page(text)]);
  const due = find(result, e => e.type === "Deadline");
  assert.equal(due.date, "2026-10-05");            // Oct 4 is a Sunday
  assert.match(due.notes, /Counted 20 days after service \(Sep 14, 2026\) = Oct 4, 2026/);
  assert.match(due.notes, /Sun Oct 4, 2026 is a Sunday, so it moved to Mon Oct 5, 2026/);
});

test("anchors can come from the caller, and a missing start date is reported", () => {
  const text = "Defendant shall respond within 21 days of service.";
  assert.deepEqual(D.extractFromPages([page(text)]).events, []);
  assert.equal(D.extractFromPages([page(text)]).unresolved.length, 1);
  const withAnchor = D.extractFromPages([page(text)], { anchors: { service: { date: "2026-09-14" } } });
  assert.equal(withAnchor.events[0].date, "2026-10-05");
  assert.equal(withAnchor.unresolved.length, 0);
});

test("a deadline with no stated start falls back to the order date, then says it assumed that", () => {
  const text = "ORDER. The parties shall exchange witness lists within ten days. SO ORDERED this 1st day of March, 2027.";
  const due = find(D.extractFromPages([page(text)]), e => e.type === "Deadline");
  assert.equal(due.date, "2027-03-11");
  assert.match(due.notes, /doesn't say what to count from/);
});

test("business and court days are counted as court days", () => {
  const text = "Served on September 4, 2026. Defendant shall respond within 5 business days of service.";
  const due = find(D.extractFromPages([page(text)]), e => e.type === "Deadline");
  assert.equal(due.date, "2026-09-14");   // Labor Day (Sep 7) is skipped
  assert.match(due.notes, /5 court days/);
});

test("dates that are only recited or mentioned are left out", () => {
  const recital = "Following a hearing on January 5, 2026, the Court finds that the motion is denied. The parties signed the Agreement on March 3, 2026. The incident happened on 4/2/2025.";
  assert.deepEqual(D.extractFromPages([page(recital)]).events, []);
  assert.deepEqual(D.extractFromPages([page("")]).events, []);
  assert.deepEqual(D.extractFromPages([]).events, []);
});

test("a motion's filing date inside a hearing sentence isn't taken as this document's filing date", () => {
  const text = "The motion filed on September 1, 2026 will be heard on October 20, 2026 at 10:00 a.m.";
  const result = D.extractFromPages([page(text)]);
  assert.equal(find(result, e => e.date === "2026-09-01").title, "Related filing");
  assert.equal(find(result, e => e.type === "Hearing").time, "10:00");
});

test("times and places are kept for court dates only", () => {
  const text = "Responses are due on or before October 6, 2026 at 5:00 p.m. in Courtroom 2. Trial begins March 1, 2027 at 9:00 a.m. in Courtroom 2.";
  const result = D.extractFromPages([page(text)]);
  const deadline = find(result, e => e.type === "Deadline");
  assert.equal(deadline.time, "");
  assert.equal(deadline.location, "");
  assert.equal(find(result, e => e.type === "Trial").time, "09:00");
});

test("events carry the page they were found on, and an anchor on one page counts a deadline on another", () => {
  const pages = [
    page("NOTICE OF HEARING. Filed in Office this 15th day of September, 2026.", 1),
    page("Defendant shall respond within 14 days of filing.", 2)
  ];
  const result = D.extractFromPages(pages);
  assert.equal(find(result, e => e.type === "Filing Date").page, 1);
  const due = find(result, e => e.type === "Deadline");
  assert.equal(due.page, 2);
  assert.equal(due.date, "2026-09-29");
});

test("the same hearing named twice becomes one event, keeping the time and place", () => {
  const text = "NOTICE OF HEARING on October 20, 2026. The hearing will be held on October 20, 2026 at 9:30 a.m. in Courtroom 3B.";
  const hearings = D.extractFromPages([page(text)]).events.filter(e => e.type === "Hearing");
  assert.equal(hearings.length, 1);
  assert.equal(hearings[0].time, "09:30");
  assert.equal(hearings[0].location, "Courtroom 3B");
});

test("typographic apostrophes in a PDF's text don't break titles", () => {
  const text = "Georgia. Plaintiff’s response to the motion shall be filed on or before October 6, 2026.";
  const due = find(D.extractFromPages([page(text)]), e => e.type === "Deadline");
  assert.equal(due.title, "Plaintiff's response to the motion due");
});

test("the sample clerk PDFs' text gives the expected events", () => {
  const { NOTICE_OF_HEARING, SCHEDULING_ORDER } = require("../test-fixtures/make-clerk-pdfs");
  const asPages = (doc) => doc.map((lines, i) => page(lines.join(" "), i + 1));
  const notice = D.extractFromPages(asPages(NOTICE_OF_HEARING));
  assert.deepEqual(notice.events.map(e => [e.date, e.type]), [["2026-09-15", "Filing Date"], ["2026-09-16", "Service Date"], ["2026-10-06", "Deadline"], ["2026-10-20", "Hearing"]]);
  const order = D.extractFromPages(asPages(SCHEDULING_ORDER));
  assert.equal(order.docType, "Scheduling Order");
  assert.deepEqual(order.events.map(e => e.date), ["2026-11-03", "2026-11-17", "2027-03-31", "2027-04-30", "2027-05-20", "2027-06-07"]);
  assert.equal(order.events.find(e => e.type === "Trial").page, 2);
  assert.equal(order.unresolved.length, 1);
});

test("guessDocType reads the heading", () => {
  const type = (text) => D.guessDocType([page(text)]);
  assert.equal(type("NOTICE OF HEARING Please take notice"), "Notice of Hearing");
  assert.equal(type("CASE MANAGEMENT ORDER"), "Scheduling Order");
  assert.equal(type("ORDER ON DEFENDANT'S MOTION"), "Order");
  assert.equal(type("SUMMONS You are hereby summoned"), "Summons");
  assert.equal(type("COMPLAINT FOR BREACH OF CONTRACT"), "Complaint");
  assert.equal(type("DEFENDANT'S ANSWER AND DEFENSES"), "Answer");
  assert.equal(type("PLAINTIFF'S MOTION TO COMPEL"), "Motion");
  assert.equal(type("CERTIFICATE OF SERVICE"), "Certificate of Service");
  assert.equal(type("random text"), "Other");
  assert.equal(D.guessDocType([]), "Other");
});

// --- Comparing with the calendar -----------------------------------------------------------------

test("an event on the same date with a similar title is a duplicate", () => {
  const existing = [{ title: "Motion hearing", date: "2026-10-20", type: "Hearing" }];
  assert.equal(D.isDuplicateEvent({ title: "Hearing on Motion to Dismiss", date: "2026-10-20" }, existing[0]), true);
  assert.equal(D.isDuplicateEvent({ title: "Hearing", date: "2026-10-20" }, existing[0]), true);
  assert.equal(D.isDuplicateEvent({ title: "Hearing", date: "2026-10-21" }, existing[0]), false);
  assert.equal(D.isDuplicateEvent({ title: "Jury trial", date: "2026-10-20" }, existing[0]), false);
  assert.equal(D.isDuplicateEvent({ title: "hearing", date: "2026-10-20" }, { title: "Hearing", date: "2026-10-20T00:00:00" }), true);
  assert.equal(D.isDuplicateEvent(null, existing[0]), false);
});

test("markDuplicates names the event already on the calendar", () => {
  const existing = [{ title: "Answer due", date: "2026-10-16", type: "Deadline" }, { title: "Pretrial conference", date: "2026-12-15", type: "Conference" }];
  const marked = D.markDuplicates([
    { title: "Defendant: file an answer", date: "2026-10-16" },
    { title: "Answer due", date: "2026-10-16" },
    { title: "Pretrial conference", date: "2026-12-16" },
    { title: "Pretrial conference", date: "2026-12-15" }
  ], existing);
  assert.deepEqual(marked.map(p => p.duplicateOf), ["Answer due", "Answer due", "", "Pretrial conference"]);
});

test("titleSimilarity ignores filler words and plurals", () => {
  assert.equal(D.titleSimilarity("Responses to the motion due", "Response due"), 1);
  assert.ok(D.titleSimilarity("Trial", "Hearing") < 0.5);
  assert.equal(D.titleSimilarity("", ""), 1);
  assert.equal(D.normalizeTitle("  Hearing: Motion!  "), "hearing motion");
});

test("formatDate gives nothing for a blank or malformed date instead of failing", () => {
  const { formatDate } = require("../modules/clerk-dates");
  assert.equal(formatDate("2026-09-14"), "Sep 14, 2026");
  for (const bad of ["", null, undefined, "soon", "2026-13-01", "2026-09", 20260914]) assert.equal(formatDate(bad), "", String(bad));
});
