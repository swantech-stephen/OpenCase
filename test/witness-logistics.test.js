// Witness logistics (#555): plan, call sheet, letter and deadline reminders
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../modules/witness-logistics");
const People = require("../modules/people");
const Subpoenas = require("../modules/subpoenas");
const DeadlineRules = require("../modules/deadline-rules");

function demo() {
  const c = { caseInfo: { plaintiff: "Ann Doe", defendant: "Acme Co.", caseNumber: "1:26-cv-1", court: "U.S. District Court" }, people: [] };
  People.add(c, { name: "Bea Friend", role: "Witness", contact: "555-0100" });
  People.add(c, { name: "Carl Clerk", role: "Witness" });
  People.add(c, { name: "Dr. Eve", role: "Expert" });
  People.add(c, { name: "Ann Doe", role: "Party" });
  return c;
}

test("reading the plan never changes the case", () => {
  const c = demo();
  W.rows(c); W.callSheet(c); W.deadlineEntries(c); W.letterHtml(c, "Bea Friend");
  assert.equal(c.witnessPlan, undefined);
  assert.deepEqual(W.rows(c).map(r => r.name), ["Bea Friend", "Carl Clerk", "Dr. Eve"]);
});

test("the call sheet orders witnesses, times them and flags anyone unconfirmed", () => {
  const c = demo();
  W.setTrial(c, { trialOn: "2027-03-01", courthouse: "100 Main St", reportTime: "09:30" });
  W.set(c, "Dr. Eve", { order: 1, minutes: 60, attendance: "voluntary", confirmedOn: "2027-02-20", contact: "eve@x" });
  W.set(c, "Bea Friend", { order: 2, minutes: 45, attendance: "voluntary", bring: "Her calendar; the photos" });
  W.set(c, "Carl Clerk", { order: 3, attendance: "subpoena", day: "2027-03-02" });
  const sheet = W.callSheet(c);
  assert.deepEqual(sheet.map(d => d.day), ["2027-03-01", "2027-03-02"]);
  assert.deepEqual(sheet[0].witnesses.map(w => [w.name, w.start, w.end]), [["Dr. Eve", "09:30", "10:30"], ["Bea Friend", "10:30", "11:15"]]);
  assert.equal(sheet[0].unconfirmed, 1);
  const carl = sheet[1].witnesses[0];
  assert.ok(carl.flags.some(f => f.key === "subpoena"));
  assert.ok(carl.flags.some(f => f.key === "contact"));
  const text = W.callSheetText(c);
  assert.match(text, /Brings: Her calendar; the photos/);
  assert.match(text, /! Not confirmed/);
});

test("a linked subpoena clears the flag once it is served", () => {
  const c = demo();
  const sp = Subpoenas.add(c, { recipient: "Carl Clerk", kind: "testimony" }).subpoena;
  W.set(c, "Carl Clerk", { attendance: "subpoena", subpoenaId: sp.id });
  const flagsOf = () => W.flags(c, W.rows(c).find(r => r.name === "Carl Clerk")).map(f => f.key);
  assert.ok(flagsOf().includes("subpoena-unserved"));
  sp.serviceId = "S1";
  assert.ok(!flagsOf().some(k => k.startsWith("subpoena")));
});

test("the letter gives the when, where and what to bring, and says to tell the truth", () => {
  const c = demo();
  W.setTrial(c, { trialOn: "2027-03-01", courthouse: "100 Main St" });
  W.set(c, "Bea Friend", { bring: ["Her calendar"], needs: "Spanish interpreter" });
  const html = W.letterHtml(c, "Bea Friend", { sender: "Ann Doe" });
  assert.match(html, /Dear Bea Friend/);
  assert.match(html, /Monday, March 1, 2027/);
  assert.match(html, /100 Main St/);
  assert.match(html, /Her calendar/);
  assert.match(html, /Spanish interpreter/);
  assert.match(html, /Tell the truth/);
  assert.match(html, /February 22, 2027/);
  assert.equal(W.letterHtml(c, "Nobody"), "");
});

test("reminders go on the deadline list", () => {
  const c = demo();
  W.setTrial(c, { trialOn: "2027-03-01" });
  W.set(c, "Carl Clerk", { attendance: "subpoena" });
  W.set(c, "Bea Friend", { confirmedOn: "2027-02-01" });
  const list = DeadlineRules.list(c, { now: "2027-02-01" }).filter(e => e.type === "witness");
  const carl = list.filter(e => /Carl/.test(e.title));
  assert.deepEqual(carl.map(e => e.due).sort(), ["2027-02-15", "2027-02-22"]);
  assert.ok(list.find(e => /Confirm Bea/.test(e.title)).done);
  assert.equal(W.set(c, "Nobody", {}).error.includes("People"), true);
});
