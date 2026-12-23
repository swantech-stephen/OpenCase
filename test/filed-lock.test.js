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

// normalizeCaseData runs every time a case is loaded. It is a browser module, so it is run here in a small sandbox
// with the globals it reads.
test("filed flag on interrogatories and requests for production survives loading the case", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const read = name => fs.readFileSync(path.join(__dirname, "..", "modules", name), "utf8");

  const sandbox = {
    caseData: {
      partyRole: "Plaintiff",
      caseInfo: {},
      timeline: [{ date: "Oct 12, 2025", event: "Incident occurred", filed: true }],
      counts: [{ title: "Breach of Contract", description: "Failure to pay invoice", filed: true }],
      interrogatories: [
        { id: "a", text: "Identify all employees present", response: "", filed: true },
        { id: "b", text: "State the basis for the claim", response: "" }
      ],
      documentRequests: [{ id: "c", text: "All invoices", response: "", filed: true }]
    },
    DISCOVERY_SETS: { interrogatories: {}, documentRequests: {} },
    FILING_PARTY: { SELF: "self", REPRESENTED: "represented" },
    PartySide: require("../modules/party-side"),
    DiscoveryResponse: require("../modules/discovery-response"),
    Jurisdictions: require("../modules/jurisdictions"),
    PrecedentSearch: require("../modules/precedent-search"),
    CaseDocs: require("../modules/case-documents"),
    ProductionExport: require("../modules/production-export"),
    Damages: require("../modules/damages"),
    Testify: require("../modules/testify"),
    setTimeout,
    migrateClaimToCounts() {},
    migrateExhibitsToGroupedFormat() {},
    caseHasContent: () => true,
    newDiscoveryId: () => "new-id",
    newDraftId: () => "draft-id"
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("normalize-case-data.js"), sandbox);
  sandbox.normalizeCaseData();
  sandbox.normalizeCaseData(); // loading twice changes nothing more

  const data = sandbox.caseData;
  assert.equal(data.interrogatories[0].filed, true);
  assert.equal(data.interrogatories[1].filed, false);
  assert.equal(data.documentRequests[0].filed, true);
  assert.equal(data.timeline[0].filed, true);
  assert.equal(data.counts[0].filed, true);
  assert.equal(data.interrogatories[0].text, "Identify all employees present");
  // A case saved before tagged documents comes out with a (here empty) documents list (issue #82)
  assert.deepEqual(data.documents, []);
  // The side comes out in capitals, whatever the file had
  assert.equal(data.partyRole, "PLAINTIFF");
  data.partyRole = " defendant";
  sandbox.normalizeCaseData();
  assert.equal(data.partyRole, "DEFENDANT");
});
