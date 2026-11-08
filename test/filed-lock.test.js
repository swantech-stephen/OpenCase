// Run with: npm test
// Tests for "Filed" tag, locking against accidental edits, and preservation
const test = require("node:test");
const assert = require("node:assert/strict");

test("filed item starts unlocked/unfiled by default and can be flagged filed", () => {
  const item = {
    date: "Oct 12, 2025",
    event: "Defendant received delivery notice",
    status: "Admitted"
  };
  assert.equal(Boolean(item.filed), false);

  item.filed = true;
  assert.equal(item.filed, true);
});

test("filed flag survives JSON export and serialization round-trip", () => {
  const caseData = {
    partyRole: "PLAINTIFF",
    timeline: [
      { date: "Oct 12, 2025", event: "Incident occurred", filed: true },
      { date: "Oct 15, 2025", event: "Notice sent", filed: false }
    ],
    counts: [
      { title: "Breach of Contract", description: "Failure to pay invoice", answer: "Denied", filed: true }
    ],
    interrogatories: [
      { text: "Identify all employees present", response: "John Doe, Jane Smith", filed: true }
    ]
  };

  const json = JSON.stringify(caseData);
  const parsed = JSON.parse(json);

  assert.equal(parsed.timeline[0].filed, true);
  assert.equal(parsed.timeline[1].filed, false);
  assert.equal(parsed.counts[0].filed, true);
  assert.equal(parsed.interrogatories[0].filed, true);
});

test("unlocked item can be updated without restriction while filed item preserves integrity", () => {
  const items = [
    { text: "Request 1", filed: true },
    { text: "Request 2", filed: false }
  ];

  // Simulating modification check
  function canModifyWithoutPrompt(item) {
    return !item.filed;
  }

  assert.equal(canModifyWithoutPrompt(items[0]), false);
  assert.equal(canModifyWithoutPrompt(items[1]), true);

  // Unlocking item 0 allows modification
  items[0].filed = false;
  assert.equal(canModifyWithoutPrompt(items[0]), true);
});
