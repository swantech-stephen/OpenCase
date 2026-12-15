// propose_responses: each side numbers its own requests, so the agent says whose "No. 2" it means
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load-agent-tools");

load();
const jobs = new Map();
Object.assign(global, {
  responseFinderJobs: jobs, renderAll() {}, saveCaseState() {}, logAI() {},
  DISCOVERY_SETS: { interrogatories: { itemLabel: "Interrogatory" } }
});
const page = "INTERROGATORY NO. 2: State your address.\nANSWER: 12 Oak Street, Springfield.";
const fresh = () => {
  global.caseData = {
    partyRole: "PLAINTIFF",
    documents: [{ id: "d1", tags: ["discovery"], name: "Defendant's Answers to Plaintiff's Interrogatories", pages: [{ text: page }] }],
    interrogatories: [
      { text: "Ours one", servedBy: "PLAINTIFF" }, { text: "State your address.", servedBy: "PLAINTIFF" },
      { text: "Theirs one", servedBy: "DEFENDANT" }, { text: "Theirs two", servedBy: "DEFENDANT" }
    ]
  };
  jobs.clear();
};
const run = args => AgentTools.call("propose_responses", args, { caseData: global.caseData, claimEdit: () => null, fail: e => ({ result: { error: e } }) });

test("a number both sides use is sent back until the agent says whose it is", async () => {
  fresh();
  const out = await run({ kind: "interrogatories", responses: [{ number: 2, response: "12 Oak Street, Springfield.", page: "Pg 1" }] });
  assert.match(out.result.rejected[0].why, /Both sides have a request No\. 2/);
  assert.equal(jobs.size, 0);
});

test("side picks the right request, and the response waits under ours, not theirs", async () => {
  fresh();
  const out = await run({ kind: "interrogatories", responses: [{ number: 2, side: "ours", response: "12 Oak Street, Springfield.", page: "Pg 1" }] });
  assert.equal(out.result.ok, true, JSON.stringify(out.result));
  assert.ok(jobs.has(caseData.interrogatories[1]));
  assert.ok(!jobs.has(caseData.interrogatories[3]));
});
