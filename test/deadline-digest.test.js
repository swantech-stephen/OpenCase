const test = require("node:test");
const assert = require("node:assert");
const Digest = require("../modules/deadline-digest");

// A case with the other side's interrogatories served long ago (overdue), their RFA served recently (due soon),
// and a hearing on the clerk calendar next week
function sample() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Ann", defendant: "Bob" },
    interrogatories: [{ id: "i1", servedBy: "DEFENDANT", text: "State your name.", response: "", servedOn: "2026-01-02" }],
    timeline: [{ uid: "t1", servedBy: "DEFENDANT", event: "Admit the lease.", status: "", response: "", servedOn: "2026-05-10" }],
    clerkCalendarEvents: [{ type: "Hearing", date: "2026-06-10", title: "Motion hearing" }]
  };
}

test("prefs are cleaned", () => {
  assert.deepStrictEqual(Digest.prefs({ enabled: true, days: 99 }), { enabled: true, days: 7, overdue: true, admissions: true });
  assert.strictEqual(Digest.prefs({ admissions: false }).admissions, false);
});

test("digest sorts overdue, upcoming and admissions; email lists them", () => {
  const now = new Date("2026-06-05T12:00:00Z");
  const d = Digest.build(sample(), { now, prefs: { days: 7 } });
  assert.ok(d.overdue.some(e => /interrogator/i.test(e.title)), JSON.stringify(d));
  assert.ok(d.upcoming.some(e => e.title === "Motion hearing"));
  assert.ok(d.admissions.length >= 1);
  const mail = Digest.email([{ caseData: sample(), digest: d, url: "https://x/case" }], { days: 7 });
  assert.match(mail.subject, /overdue/);
  assert.match(mail.text, /Motion hearing/);
  assert.match(mail.text, /deemed admitted/);
  assert.match(mail.html, /Open the case/);
  // Nothing due: no email
  assert.strictEqual(Digest.email([{ caseData: {}, digest: Digest.build({}, { now }) }]), null);
  // A short window leaves the hearing out
  assert.ok(!Digest.build(sample(), { now, prefs: { days: 1 } }).upcoming.some(e => e.title === "Motion hearing"));
});

test("'today' is the computer's own day: at 9 pm in New York, a hearing today isn't overdue yet", () => {
  const { execFileSync } = require("node:child_process");
  const script = `
    const D = require(${JSON.stringify(require.resolve("../modules/deadline-digest"))});
    const c = { partyRole: "PLAINTIFF", caseInfo: {}, clerkCalendarEvents: [{ type: "Hearing", date: "2026-06-05", title: "Hearing today" }] };
    const d = D.build(c, { now: new Date("2026-06-06T01:00:00Z"), prefs: { days: 7 } });
    console.log(JSON.stringify([d.today, d.upcoming.map(e => e.title)]));`;
  const out = JSON.parse(execFileSync(process.execPath, ["-e", script], { env: { ...process.env, TZ: "America/New_York" } }).toString());
  assert.deepStrictEqual(out, ["2026-06-05", ["Hearing today"]]);
});

test("the subject's overdue count includes overdue requests for admission", () => {
  const now = new Date("2026-08-01T12:00:00Z"); // long after the RFA served 2026-05-10 was due
  const d = Digest.build(sample(), { now, prefs: { days: 7 } });
  assert.ok(d.admissions.some(e => e.date < d.today));
  const mail = Digest.email([{ caseData: sample(), digest: d }], { days: 7 });
  assert.match(mail.subject, new RegExp(`, ${d.overdue.length + d.admissions.filter(e => e.date < d.today).length} overdue`));
});
