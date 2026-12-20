const test = require("node:test");
const assert = require("node:assert");
const CourtDay = require("../modules/court-day");
const HearingPrep = require("../modules/hearing-prep");

test("arrival time is 30 minutes early in the same style", () => {
  assert.strictEqual(CourtDay.arriveBy("09:00"), "08:30");
  assert.strictEqual(CourtDay.arriveBy("1:15 PM"), "12:45 PM");
  assert.strictEqual(CourtDay.arriveBy("12:10 pm"), "11:40 AM");
  assert.strictEqual(CourtDay.arriveBy("morning"), "");
});

test("a motion hearing's kit: place, arrival, its papers and prep-card exhibits", () => {
  const caseData = {
    clerkCalendarEvents: [{ type: "Hearing", date: "2026-05-04", time: "09:30", title: "Hearing: Motion to Compel", location: "Fulton County Courthouse, Room 4D" }],
    drafts: [{ title: "Motion to Compel Discovery" }, { title: "Proposed Order on Motion to Compel" }, { title: "Motion for Summary Judgment" }, { title: "Response to Motion to Compel" }]
  };
  const hearing = HearingPrep.hearings(caseData)[0];
  HearingPrep.save(caseData, hearing, { argument: "", questions: [], exhibits: [{ ref: "#[Exhibit 3]", why: "" }], reminders: [] });
  const k = CourtDay.kit(caseData, hearing, { today: "2026-05-03" });
  assert.strictEqual(k.kind, "motion");
  assert.strictEqual(k.daysLeft, 1);
  assert.strictEqual(k.where.arrive, "09:00");
  assert.match(k.where.mapUrl, /Room%204D/);
  const bring = k.bring.join("\n");
  assert.match(bring, /Motion to Compel Discovery; Response to Motion to Compel/);
  assert.doesNotMatch(bring, /Summary Judgment|Proposed Order/);
  assert.match(bring, /Exhibit 3/);
  assert.match(bring, /prep cards/);
  const html = CourtDay.html(k, { caseTitle: "Doe v. Roe" });
  assert.match(html, /tomorrow/);
  assert.match(html, /not legal advice/);
  assert.strictEqual(CourtDay.next(caseData, { today: "2026-05-01" }).key, hearing.key);
});

test("a remote trial: video link, no map or security, trial steps", () => {
  const caseData = { clerkCalendarEvents: [{ type: "Trial", date: "2026-06-01", title: "Bench trial", location: "Zoom https://zoom.us/j/123" }] };
  const k = CourtDay.kit(caseData, HearingPrep.hearings(caseData)[0], { today: "2026-05-30" });
  assert.strictEqual(k.kind, "trial");
  assert.strictEqual(k.where.link, "https://zoom.us/j/123");
  assert.strictEqual(k.where.mapUrl, "");
  assert.strictEqual(k.where.security, "");
  assert.ok(k.happens.some(t => /Opening statements/.test(t)));
  assert.ok(k.check.some(t => /video link/.test(t)));
});

test("a notification the evening before, once", () => {
  const AppNotify = require("../modules/app-notify");
  const caseData = { clerkCalendarEvents: [{ type: "Hearing", date: "2026-05-04", time: "09:30", title: "Hearing: Motion to Compel" }] };
  const morning = AppNotify.due(caseData, { now: new Date(2026, 4, 3, 9) }).filter(n => n.key.startsWith("courtday:"));
  assert.strictEqual(morning.length, 0);
  const evening = AppNotify.due(caseData, { now: new Date(2026, 4, 3, 18) }).filter(n => n.key.startsWith("courtday:"));
  assert.strictEqual(evening.length, 1);
  assert.strictEqual(evening[0].title, "Court tomorrow");
  assert.strictEqual(AppNotify.due(caseData, { now: new Date(2026, 4, 3, 19), sent: [evening[0].key] }).filter(n => n.key.startsWith("courtday:")).length, 0);
});

test("copies count the court, each other side, the witness at trial and you; trial exhibits bring the original; ticks are kept (#557)", () => {
  const TrialExhibits = require("../modules/trial-exhibits");
  const ProductionExport = require("../modules/production-export");
  const caseData = {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Ann Doe", defendant: "Acme Co.; Bo Ray" },
    exhibits: [{ id: "Exhibit 1", userDescription: "Lease", pages: [] }],
    clerkCalendarEvents: [{ type: "Trial", date: "2099-03-02", time: "09:00", title: "Bench trial", location: "Courtroom 4B" }]
  };
  TrialExhibits.set(caseData, caseData.exhibits.map(ex => ProductionExport.keyOf(ex)));
  const h = HearingPrep.hearings(caseData)[0];
  const before = JSON.stringify(caseData);
  let k = CourtDay.kit(caseData, h);
  assert.strictEqual(JSON.stringify(caseData), before, "the kit doesn't change the case");
  assert.strictEqual(k.copies.count, 5);
  const bring = k.bring.join("\n");
  assert.match(bring, /P-1: Lease: the original, pre-marked, plus five copies \(the court, other side 1, other side 2, the witness, you\)/);
  assert.match(bring, /The trial exhibit list: five copies/);
  CourtDay.setTick(caseData, h, "A photo ID", true);
  k = CourtDay.kit(caseData, h);
  assert.deepStrictEqual(k.done, ["A photo ID"]);
  assert.match(CourtDay.html(k), /☑<\/span> A photo ID/);
  assert.match(CourtDay.html(k, { tickable: true }), /data-cdk-tick="0" checked/);
  const hearingKit = CourtDay.kit({ caseInfo: { plaintiff: "A", defendant: "B" }, partyRole: "PLAINTIFF", clerkCalendarEvents: [{ type: "Hearing", date: "2099-01-01", title: "Hearing" }] },
    { key: "x", date: "2099-01-01", title: "Hearing", type: "Hearing" });
  assert.match(hearingKit.bring.join("\n"), /Three copies \(the court, the other side, you\)/);
});

test("Court day packet (#1138): prep cards become the outline, their exhibits are named, objections say how to object", () => {
  const CompanionApps = require("../modules/companion-apps");
  const caseData = {
    clerkCalendarEvents: [{ date: "2027-03-10", time: "9:00 AM", title: "Hearing on motion to compel", type: "Hearing", location: "Room 4B, 100 Main St" }],
    exhibits: [{ id: "Exhibit 1", userDescription: "The lease", pages: [{ rawText: "Lease" }, { rawText: "Page 2" }] }, { id: "Exhibit 2", userDescription: "Rent ledger", pages: [{ rawText: "x" }] }],
    drafts: []
  };
  const h = HearingPrep.hearings(caseData, { today: "2027-03-01" })[0];
  HearingPrep.save(caseData, h, { argument: { headline: "They never answered", points: [{ point: "No answers to #[Exhibit 1] requests", cites: [] }], ask: "Compel answers in 14 days" },
    questions: [{ question: "Did you confer?", answer: "Yes, by letter", cites: [] }], exhibits: [{ ref: "#[Exhibit 1]", why: "the lease" }], reminders: ["Bring the letter"] });
  const p = CourtDay.packet(caseData, h, { today: "2027-03-01", caseTitle: "A v. B" });
  assert.strictEqual(p.key, h.key);
  assert.strictEqual(p.arrive, "8:30 AM");
  assert.deepStrictEqual(p.outline.map(o => o.head), ["Argument", "Questions the judge may ask", "Reminders"]);
  assert.ok(p.outline[0].lines.includes("1. No answers to Exhibit 1 requests"), "tags are shown as plain names");
  assert.deepStrictEqual(p.exhibits.map(e => [e.label, e.title, e.index, e.pageCount]), [["Exhibit 1", "The lease", 0, 2]]);
  const hearsay = p.objections.find(o => o.label === "Hearsay");
  assert.strictEqual(hearsay.say, "Objection, Your Honor. Hearsay.");
  assert.strictEqual(p.objections.find(o => /Nonresponsive/.test(o.label)).say, "Objection, Your Honor. Nonresponsive.");

  // What the phone gets is cleaned: page ids only, a bad link dropped, no packet without a hearing
  const cleaned = CompanionApps.cleanConfig("court", { ...p, link: "javascript:alert(1)", exhibits: [{ label: "Exhibit 1", title: "The lease", pages: [3, "4", -1, "x"] }] });
  assert.deepStrictEqual(cleaned.exhibits[0].pages, [3, 4]);
  assert.strictEqual(cleaned.link, "");
  assert.deepStrictEqual(CompanionApps.packetPages(cleaned), [3, 4]);
  assert.deepStrictEqual(CompanionApps.cleanConfig("court", {}), {});

  // A note from the phone is kept with its hearing
  assert.strictEqual(CourtDay.addNote(caseData, h.key, { text: "" }), null);
  CourtDay.addNote(caseData, h.key, { at: "2027-03-10T09:40", text: "Judge granted it; answers in 14 days", nextDate: "2027-04-02", nextWhat: "Status conference" });
  assert.deepStrictEqual(CourtDay.notes(caseData, h.key).map(n => [n.text, n.nextDate, n.nextWhat]), [["Judge granted it; answers in 14 days", "2027-04-02", "Status conference"]]);
});
