const test = require("node:test");
const assert = require("node:assert/strict");
const CA = require("../modules/court-access");
const ProSe = require("../modules/pro-se-guide");
const DemoCases = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));

test("adds requests, needs a kind, a name and (for an interpreter) a language", () => {
  const c = demo();
  assert.match(CA.add(c, { who: "Pip", kind: "nope" }).error, /Pick what is needed/);
  assert.match(CA.add(c, { who: "", kind: "sign" }).error, /who needs it/);
  assert.match(CA.add(c, { who: "Pip", kind: "interpreter" }).error, /language/);
  const { request } = CA.add(c, { who: "Pip", kind: "interpreter", detail: "Spanish (Mexican)", date: "2026-02-01" });
  assert.equal(request.status, "To send");
  assert.equal(CA.list(c).length, 1);
  CA.update(c, request.id, { status: "Sent", today: "2026-01-05" });
  assert.equal(request.sentOn, "2026-01-05");
  assert.ok(CA.remove(c, request.id));
  assert.equal(CA.list(c).length, 0);
});

test("due: unsent requests for a hearing within three weeks, or with no date", () => {
  const c = demo();
  CA.add(c, { who: "A", kind: "sign", date: "2026-01-20" });
  CA.add(c, { who: "B", kind: "mobility", date: "2026-03-20" });
  CA.add(c, { who: "C", kind: "remote" });
  const sent = CA.add(c, { who: "D", kind: "hearing", date: "2026-01-10" }).request;
  CA.update(c, sent.id, { status: "Sent" });
  assert.deepEqual(CA.due(c, { today: "2026-01-05" }).map(r => r.who), ["A", "C"]);
});

test("the request letter names the case, what is needed and the hearing", () => {
  const c = demo();
  c.caseInfo.caseNumber = "26-CV-1";
  const { request } = CA.add(c, { who: "Brick Mason", kind: "interpreter", detail: "Portuguese", date: "2026-02-01", hearingKey: "2026-02-01|Motion hearing" });
  const html = CA.letterHtml(c, request, { we: "Pip Porcino" });
  assert.match(html, /Case No\. 26-CV-1/);
  assert.match(html, /a Portuguese interpreter for Brick Mason/);
  assert.match(html, /2026-02-01 \(Motion hearing\)/);
  const mine = CA.add(c, { who: "Pip Porcino", kind: "mobility", detail: "wheelchair access" }).request;
  assert.match(CA.letterHtml(c, mine, { we: "Pip Porcino" }), /mobility or seating, wheelchair access for me/);
});

test("next steps: an unsent request before a hearing, and the interpreter note on the Spanish screen", () => {
  const c = demo();
  const now = new Date("2026-01-05T12:00:00");
  assert.ok(ProSe.nextSteps(c, { now, limit: 0, lang: "es" }).some(s => s.id === "court-access-es"));
  assert.ok(!ProSe.nextSteps(c, { now, limit: 0 }).some(s => s.id === "court-access-es"));
  CA.add(c, { who: "Pip", kind: "interpreter", detail: "Spanish", date: "2026-01-15" });
  const step = ProSe.nextSteps(c, { now, limit: 0, lang: "es" }).find(s => s.id === "court-access");
  assert.ok(step);
  assert.match(step.title, /spoken-language interpreter request before/);
  assert.ok(!ProSe.nextSteps(c, { now, limit: 0, lang: "es" }).some(s => s.id === "court-access-es"));
});
