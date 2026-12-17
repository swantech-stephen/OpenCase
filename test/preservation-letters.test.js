const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/preservation-letters");
const C = require("../modules/correspondence");

const caseData = () => ({ timeline: [
  { date: "2025-03-02", event: "Store camera filmed the fall near aisle 4" },
  { date: "2025-03-05", event: "Manager texted me about the incident report" },
  { date: "2025-02-28", event: "Signed the lease" }
] });

test("suggests kinds of evidence from the chronology and its date range", () => {
  const cd = caseData();
  const ids = P.suggestions(cd).map(s => s.id);
  assert.deepStrictEqual(ids, ["video", "messages", "business"]);
  assert.deepStrictEqual(P.dateRange(cd), { dateFrom: "2025-02-28", dateTo: "2025-03-05" });
  const items = P.itemsFor(["video"]);
  assert.ok(items.length === 3 && /camera footage/.test(items[1]));
});

test("adds, updates and logs a sent letter once in correspondence", () => {
  const cd = caseData();
  assert.ok(P.add(cd, { recipient: "" }).error);
  const { letter } = P.add(cd, { recipient: "Acme Grocery", role: "third", items: "- footage\n- incident report", dateFrom: "2025-03-01" });
  assert.strictEqual(letter.id, "PL1");
  assert.deepStrictEqual(letter.items, ["footage", "incident report"]);
  assert.strictEqual(P.status(letter).state, "draft");
  P.markSent(cd, "pl1", { date: "2025-03-10", method: "Certified mail" });
  P.markSent(cd, "PL1", { date: "2025-03-10" });
  assert.strictEqual(C.list(cd).length, 1);
  assert.strictEqual(C.list(cd)[0].with, "Acme Grocery");
  P.update(cd, "PL1", { replyOn: "2025-03-15", reply: "We will keep it." });
  assert.strictEqual(P.status(P.find(cd, "PL1")).state, "replied");
  const html = P.letterHtml(cd, P.find(cd, "PL1"), { from: ["Jane <Doe>"], caseName: "Doe v. Acme", today: "2025-03-09" });
  assert.match(html, /March 1, 2025 through the present/);
  assert.match(html, /Jane &lt;Doe&gt;/);
  assert.ok(P.remove(cd, "PL1"));
});

test("a chronology date written out reads as the same day in any time zone", () => {
  const { execFileSync } = require("node:child_process");
  const code = 'const P=require("./modules/preservation-letters");const c={timeline:[{date:"Oct 12, 2025",event:"camera footage of the fall"}]};process.stdout.write(JSON.stringify(P.dateRange(c)))';
  const run = tz => execFileSync(process.execPath, ["-e", code], { env: { ...process.env, TZ: tz }, cwd: require("node:path").join(__dirname, "..") }).toString();
  const east = run("Asia/Tokyo"), west = run("America/Los_Angeles");
  assert.strictEqual(east, JSON.stringify({ dateFrom: "2025-10-12", dateTo: "2025-10-12" }));
  assert.strictEqual(west, east);
});
