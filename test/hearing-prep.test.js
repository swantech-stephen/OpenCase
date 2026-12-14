const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../modules/hearing-prep");
const { DEMO_CASES } = require("../modules/demo-cases");

const fresh = () => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.jack.data));
  c.clerkCalendarEvents = [
    { title: "Hearing on Motion to Compel", date: "2026-07-10", time: "09:30", type: "Hearing", location: "Courtroom 4B" },
    { title: "Answer due", date: "2026-07-01", type: "Deadline" },
    { title: "Status conference", date: "2026-02-01", type: "Conference" }
  ];
  return c;
};

test("hearings lists hearings and conferences from today on, soonest first", () => {
  const list = H.hearings(fresh(), { today: "2026-06-01" });
  assert.deepEqual(list.map(h => h.title), ["Hearing on Motion to Compel"]);
  assert.equal(list[0].key, "2026-07-10|Hearing on Motion to Compel");
  assert.equal(H.hearings(fresh()).length, 2);
  assert.equal(H.motionKind("Hearing on Motion to Compel"), "compel");
});

test("the request carries the motion, the facts and the exhibits; citations that point at nothing are dropped", () => {
  const c = fresh();
  const hearing = H.hearings(c, { today: "2026-06-01" })[0];
  const m = H.buildMessages(c, hearing, { motion: "Plaintiff moves to compel answers to Interrogatories 1-3.", motionTitle: "Motion to Compel", role: "plaintiff" });
  assert.match(m[0].content, /never invent an exhibit/);
  assert.match(m[1].content, /THE MOTION \(Motion to Compel\):\nPlaintiff moves to compel/);
  assert.match(m[1].content, /EXHIBITS \(cite as #\[Exhibit N\]/);
  assert.match(m[1].content, /- Exhibit 1/);

  const cards = H.normalize({
    argument: { headline: "They never answered.", points: [{ point: "The bill of sale #[Exhibit 1] shows the sale.", cites: ["#[Exhibit 1]", "#[Exhibit 99]"] }, { point: "See #[Exhibit 77].", cites: [] }], ask: "Order answers within 10 days." },
    questions: [{ question: "Did you confer?", answer: "Yes, by letter.", cites: ["Exhibit 1"] }],
    exhibits: [{ ref: "#[Exhibit 1]", why: "The sale" }, { ref: "#[Exhibit 1]", why: "dup" }, { ref: "#[Exhibit 50]", why: "made up" }],
    reminders: ["Bring three copies."]
  }, c);
  assert.deepEqual(cards.argument.points[0].cites, ["#[Exhibit 1]"]);
  assert.equal(cards.argument.points[0].point, "The bill of sale #[Exhibit 1] shows the sale.");
  assert.equal(cards.argument.points[1].point, "See Exhibit 77.", "an unknown tag is unwrapped");
  assert.deepEqual(cards.questions[0].cites, ["#[Exhibit 1]"]);
  assert.deepEqual(cards.exhibits, [{ ref: "#[Exhibit 1]", why: "The sale" }]);
  assert.equal(cards.dropped, 3);

  H.save(c, hearing, cards, { motionTitle: "Motion to Compel", at: "2026-06-02T00:00:00Z" });
  assert.equal(H.saved(c, hearing).cards.argument.ask, "Order answers within 10 days.");
  const html = H.cardsHtml(cards, hearing, { caseTitle: "Jack v. Jill", motionTitle: "Motion to Compel" });
  assert.equal((html.match(/class="hp-card"/g) || []).length, 3);
  assert.match(html, /I ask the Court to:<\/strong> Order answers within 10 days\./);
  assert.match(html, /Did you confer\?/);
});
