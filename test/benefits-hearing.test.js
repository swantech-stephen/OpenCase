const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/benefits-hearing");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and dates", () => {
  const c = {};
  assert.match(B.addNotice(c, {}).error, /program/);
  assert.match(B.addNotice(c, { program: "x" }).error, /Program/);
  assert.match(B.addNotice(c, { program: "snap" }).error, /date on the notice/);
  assert.match(B.addNotice(c, { program: "snap", noticeOn: "2026-01-01", requestDays: -3 }).error, /positive/);
  B.addNotice(c, { program: "snap", action: "ended", noticeOn: "2026-01-01", effectiveOn: "2026-01-15" });
  B.addNotice(c, { program: "medicaid", action: "denied", noticeOn: "2026-01-01", requestDays: 30 });
  B.addNotice(c, { program: "tanf", action: "reduced", noticeOn: "2026-01-01" });
  assert.deepEqual(B.dates(c).map(d => [d.requestBy, d.keepBy]), [["2026-04-01", "2026-01-14"], ["2026-01-31", ""], ["", "2026-01-11"]]);
});

test("warnings", () => {
  const c = {};
  B.addNotice(c, { program: "snap", action: "ended", noticeOn: "2026-01-01", effectiveOn: "2026-01-15" });
  B.addNotice(c, { program: "medicaid", noticeOn: "2025-01-01" });
  B.addNotice(c, { program: "housing", noticeOn: "2026-01-02" });
  B.addProof(c, { what: "Pay stubs" });
  let w = B.warnings(c, { today: "2026-01-05" }).join(" | ");
  assert.match(w, /SNAP \(food stamps\): to keep benefits during the appeal, ask for a hearing by 2026-01-14/);
  assert.match(w, /Medicaid: the 90-day deadline to ask for a hearing was 2025-04-01/);
  assert.match(w, /Housing assistance .*: the deadline is on your notice/);
  assert.match(w, /may ask you to repay/);
  assert.match(w, /Ask for your case file/);
  assert.match(w, /Still to gather: Pay stubs/);
  B.updateNotice(c, "N1", { requestedOn: "2026-01-20" });
  w = B.warnings(c, { today: "2026-01-21" }).join(" | ");
  assert.match(w, /asked for after 2026-01-14, so benefits may not continue/);
});

test("drafts and suggested proof", () => {
  const c = {};
  B.set(c, { name: "Jane <Roe>", caseNumber: "C-1", agency: "DFCS" });
  B.addNotice(c, { program: "snap", action: "reduced", noticeOn: "2026-01-01", reason: "income over limit", amount: "$200 to $50" });
  B.addProof(c, { what: "Pay stubs", have: true });
  const r = B.requestHtml(c, "N1", { today: "2026-01-05" });
  assert.match(r, /Jane &lt;Roe&gt;/);
  assert.match(r, /notice dated January 1, 2026 that reduced my SNAP/);
  assert.match(r, /income over limit/);
  assert.match(r, /continue at the current level/);
  assert.match(B.fileRequestHtml(c), /complete case file/);
  const s = B.statementHtml(c, "N1");
  assert.match(s, /\$200 to \$50/);
  assert.match(s, /restore benefits/);
  assert.equal(B.requestHtml(c, "N9"), "");
  assert.ok(B.suggestedProof(c).includes("Utility bills"));
});

test("deadlines and case kind", () => {
  const c = {};
  B.addNotice(c, { program: "snap", action: "ended", noticeOn: "2099-01-01", effectiveOn: "2099-01-15", hearingOn: "2099-02-20" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-02T12:00:00Z") }).filter(x => x.kind === "benefits-hearing");
  assert.deepEqual(e.map(x => x.due).sort(), ["2099-01-14", "2099-02-20", "2099-04-01"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "They cut off my food stamps and I want a fair hearing" } }).id, "benefits");
});
