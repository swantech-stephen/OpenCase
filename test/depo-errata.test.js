const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/depo-errata");
const DeadlineRules = require("../modules/deadline-rules");

const sheet = (page, rows) => `${page}\n${rows.map((r, i) => `${i + 1}  ${r}`).join("\n")}`;
const transcript = () => ({
  id: "Exhibit 9", deposition: { witness: "Pat Doe", date: "2026-05-01" },
  pages: [{ rawText: sheet(12, ["Q. Did you see the truck?", "A. Yes, I saw it at 3:15.", "Q. Was it red?", "A. It was red."]) }]
});

test("a change keeps the original line, needs a reason, and replaces an earlier change to the same line", () => {
  const ex = transcript();
  assert.match(E.addChange(ex, { page: 12, line: 2, change: "A. Yes, I saw it at 3:15." }).error, /reason/);
  assert.match(E.addChange(ex, { page: 0, line: 2, change: "x", reason: "y" }).error, /page and line/);
  const r = E.addChange(ex, { page: "12:4", change: "A. It was maroon.", reason: "Transcription error" });
  assert.strictEqual(r.original, "A. It was red.");
  E.addChange(ex, { page: 12, line: 2, change: "A. Yes, I saw it at 3:50.", reason: "Misspoke" });
  E.addChange(ex, { page: 12, line: 4, change: "A. It was dark red.", reason: "Clarify" });
  assert.deepStrictEqual(E.state(ex).changes.map(c => `${c.page}:${c.line}`), ["12:2", "12:4"]);
  assert.strictEqual(E.state(ex).changes[1].change, "A. It was dark red.");
  assert.ok(E.removeChange(ex, "12:2"));
  assert.strictEqual(E.state(ex).changes.length, 1);
});

test("changes of substance are flagged; spelling fixes are not", () => {
  assert.ok(E.isSubstantive("A. Yes.", "A. No."));
  assert.ok(E.isSubstantive("A. I saw it.", "A. I did not see it."));
  assert.ok(E.isSubstantive("A. At 3:15.", "A. At 3:50."));
  assert.ok(!E.isSubstantive("A. It was Smyth's car.", "A. It was Smith's car."));
  assert.ok(!E.isSubstantive("A. I went to the store.", "A. I went to the store,"));
});

test("the review deadline runs from when the transcript is available and shows until signed", () => {
  const ex = transcript();
  E.set(ex, { reviewRequested: true, availableOn: "2026-06-01" });
  assert.strictEqual(E.dueOn(ex), "2026-07-01");
  const caseData = { exhibits: [ex] };
  const mine = E.deadlineEntries(caseData, { today: "2026-06-10" });
  assert.strictEqual(mine.length, 1);
  assert.strictEqual(mine[0].due, "2026-07-01");
  assert.ok(DeadlineRules.list(caseData, { now: new Date("2026-06-10T12:00:00Z") }).some(d => d.id === "errata-Exhibit 9"));
  E.set(ex, { signedOn: "2026-06-20" });
  assert.strictEqual(E.deadlineEntries(caseData, { today: "2026-06-10" }).length, 0);
});

test("the sheet lists each change with its original words; GA asks for a notary", () => {
  const ex = transcript();
  assert.ok(E.missing(ex).some(m => /asked for before the deposition ends/.test(m)));
  E.addChange(ex, { page: 12, line: 4, change: "A. It was maroon.", reason: "Transcription error" });
  const us = E.errataHtml(ex, { law: "US" });
  assert.match(us, /A\. It was red\./);
  assert.match(us, /maroon/);
  assert.match(us, /penalty of perjury/);
  assert.match(E.errataHtml(ex, { law: "GA" }), /Notary Public/);
  E.addChange(ex, { page: 99, line: 1, change: "x", reason: "y" });
  assert.ok(E.missing(ex).some(m => /Page 99, line 1/.test(m)));
});
