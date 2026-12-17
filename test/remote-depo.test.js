const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/remote-depo");

const base = () => ({ depoNotices: [{ id: "DN1", deponent: "Pat Lee", kind: "nonparty", date: "2027-02-10", time: "10:00", method: "stenographic", status: "Noticed" }] });

test("add from a notice or by name; edit, checklist and remove", () => {
  const c = base();
  assert.match(R.add(c, {}).error, /Name who/);
  const a = R.add(c, { noticeId: "DN1" }).depo;
  assert.deepEqual([a.id, a.deponent, a.date, a.time, a.recording, a.platform], ["RD1", "Pat Lee", "2027-02-10", "10:00", "steno", "zoom"]);
  const b = R.add(c, { deponent: "Acme Corp", platform: "bad", exhibits: "share" }).depo;
  assert.deepEqual([b.id, b.platform, b.exhibits, b.noticeId], ["RD2", "zoom", "share", ""]);
  R.edit(c, "RD1", { agreement: "refused", askedOn: "2027-01-02", done: ["link", "nope"] });
  assert.deepEqual(R.find(c, "RD1").done, ["link"]);
  R.toggleDone(c, "RD1", "camera", true);
  assert.deepEqual(R.find(c, "RD1").done, ["link", "camera"]);
  assert.ok(R.remove(c, "RD2"));
  assert.equal(R.list(c).length, 1);
  assert.deepEqual(R.list({}), []);
});

test("warnings follow the agreement, recording, witness and dates", () => {
  const c = base(), d = R.add(c, { noticeId: "DN1", recording: "video" }).depo;
  let w = R.warnings(c, d, { today: "2027-01-01" });
  assert.ok(w.some(x => /written agreement of the parties or a court order \(Fed\. R\. Civ\. P\. 30\(b\)\(4\)\)/.test(x)));
  assert.ok(w.some(x => /notice says stenographic only/.test(x)));
  assert.ok(w.some(x => /still has to be subpoenaed/.test(x)));
  assert.ok(w.some(x => /time zone/.test(x)));
  assert.ok(R.warnings(c, d, { law: "GA" })[0].includes("O.C.G.A. § 9-11-30(b)(4)"));
  R.edit(c, d.id, { agreement: "asked", askedOn: "2027-01-01" });
  assert.ok(R.warnings(c, d, { today: "2027-01-09" }).some(x => /Follow up/.test(x)));
  R.edit(c, d.id, { agreement: "refused" });
  assert.ok(R.warnings(c, d, { today: "2027-01-09" }).some(x => /File the motion/.test(x)));
  R.edit(c, d.id, { motionFiledOn: "2027-01-10" });
  assert.ok(R.warnings(c, d, { today: "2027-02-01" }).some(x => /less than two weeks away/.test(x)));
});

test("stipulation and motion carry the terms", () => {
  const c = base(), d = R.add(c, { noticeId: "DN1", timeZone: "Eastern", interpreter: "Spanish", attendees: "one representative of each party", agreement: "refused", askedOn: "2027-01-02" }).depo;
  const s = R.stipulationHtml(c, d);
  assert.match(s, /deposition of Pat Lee, set for 2027-02-10 at 10:00 Eastern/);
  assert.match(s, /using Zoom, with the witness on camera/);
  assert.match(s, /an interpreter \(Spanish\), and one representative of each party/);
  const m = R.motionHtml(c, d, { party: "Defendant", law: "GA" });
  assert.match(m, /Defendant moves under O\.C\.G\.A\. § 9-11-30\(b\)\(4\)/);
  assert.match(m, /on 2027-01-02 to agree to a remote deposition, and they refused/);
  assert.match(m, /\(g\) Objections to the remote format/);
});
