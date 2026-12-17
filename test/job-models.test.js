const test = require("node:test");
const assert = require("node:assert");
const JobModels = require("../modules/job-models");

test("requests are sorted into jobs by their title, or by the job a call names", () => {
  assert.equal(JobModels.jobOf("Finding the response to Interrogatory No. 3"), "find");
  assert.equal(JobModels.jobOf("Reading the answer"), "read-answer");
  assert.equal(JobModels.jobOf("Indexing Exhibit 4 (Pages 1-3)"), "exhibits");
  assert.equal(JobModels.jobOf("Checking Discovery 2 against the filings"), "filings");
  assert.equal(JobModels.jobOf("Split testimony"), "testimony");
  assert.equal(JobModels.jobOf("Mock trial — opening"), "mock-trial");
  assert.equal(JobModels.jobOf("Drafting motion to compel"), "drafting");
  assert.equal(JobModels.jobOf("Reading Brief.pdf", "brief"), "brief");
  assert.equal(JobModels.jobOf("Reading Brief.pdf"), "");
  assert.equal(JobModels.jobOf("Something new"), "");
  assert.equal(JobModels.jobOf("Chat", "nope"), "agent");
});

test("the model for a request comes from the map, else blank (the main model)", () => {
  const map = { find: "qwen3-30b", testimony: " gemma-small ", nonsense: "x", drafting: "" };
  assert.deepEqual(JobModels.clean(map), { find: "qwen3-30b", testimony: "gemma-small" });
  assert.equal(JobModels.modelFor(map, "Finding the response to RFA 1"), "qwen3-30b");
  assert.equal(JobModels.modelFor(map, "Tighten atomic facts"), "gemma-small");
  assert.equal(JobModels.modelFor(map, "Drafting a letter"), "");
  assert.equal(JobModels.modelFor(map, "Chat", "subagent"), "");
  assert.equal(JobModels.modelFor(null, "Chat"), "");
});

test("test bench features map to jobs", () => {
  assert.equal(JobModels.fromBench("Find response"), "find");
  assert.equal(JobModels.fromBench("Mock trial judge"), "mock-trial");
  assert.equal(JobModels.fromBench("Unknown"), "");
  const ids = new Set(JobModels.JOBS.map(j => j.id));
  ["Read the answer", "Ingest discovery", "Find clerk dates", "Find response", "Check against filings", "Break down their brief", "Motion builder", "Mock trial judge"]
    .forEach(f => assert.ok(ids.has(JobModels.fromBench(f)), f));
});
