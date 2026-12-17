const test = require("node:test");
const assert = require("node:assert");
const U = require("../modules/utility-shutoff");

test("records the account and counts the days to shutoff", () => {
  const c = {};
  assert.ok(!U.set(c, { state: "TX", utility: "Lone Star Power", pastDue: "412.50", shutoffOn: "2026-12-24", medical: "yes" }).error);
  assert.strictEqual(U.read(c).pastDue, 41250);
  assert.strictEqual(U.dates(c, { today: "2026-12-17" }).daysLeft, 7);
});

test("warnings mention the medical certificate and assistance", () => {
  const c = {}; U.set(c, { state: "TX", medical: "yes", shutoffOn: "2026-12-24" });
  const w = U.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /medical/i);
  assert.match(w, /LIHEAP|211/);
});

test("drafts name the utility and the past-due amount", () => {
  const c = {}; U.set(c, { state: "GA", utility: "Peach Electric", account: "A-1", pastDue: "300" });
  assert.match(U.planHtml(c, { name: "Pat Doe" }), /Peach Electric/);
  assert.match(U.planHtml(c, { name: "Pat Doe" }), /\$300\.00/);
  assert.match(U.complaintHtml(c, { name: "Pat Doe" }), /Commission/);
  assert.ok(U.checklistHtml(c).length > 50);
});

test("deadline entries for the shutoff date", () => {
  const c = {}; U.set(c, { shutoffOn: "2026-12-24" });
  assert.ok(U.deadlineEntries(c, { today: "2026-12-17" }).some(e => e.id === "ut-shutoff" && e.due === "2026-12-24"));
  assert.ok(U.set(c, { state: "ZZ" }).error);
});
