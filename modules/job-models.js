// Model for each job: send each kind of AI work to the LM Studio model that does it best. A small fast model can
// split testimony and suggest connections while a larger one reads the answer or drives the agent; the AI test
// bench (#309) says which model scored best on each. Requests a job doesn't cover use the main model. LM Studio
// loads a model on its first request when just-in-time loading is on, or it must already be loaded.
// Pure (no DOM): the setting lives in AI settings (open-ai-settings.js); jobModelFor() in active-ai-model.js.
//
//   JobModels.JOBS -> [{ id, label, hint }]
//   JobModels.jobOf(title, job) -> the job id an AI request belongs to ("" for none)
//   JobModels.modelFor(map, title, job) -> the model for it, or ""
//   JobModels.fromBench(feature) -> the job a test bench feature measures
//   JobModels.clean(map) -> { jobId: model } with only known jobs and non-empty models
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JobModels = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));

  // match: the AI log titles of the job's requests; a call site can also name its job outright
  const JOBS = [
    { id: "agent", label: "The agent (chat)", hint: "Chat and Agent replies, and choosing which tools to use", match: /^(Agent|Chat)$/ },
    { id: "subagent", label: "Subagents and plan steps", hint: "Each subagent the agent starts, and each step of a plan", match: /^Subagent$/ },
    { id: "browse", label: "Looking through the documents", hint: "Listing, skimming and reading pages to find something", match: /^(Browse the documents|Looking through the documents)/ },
    { id: "find", label: "Find response", hint: "Finding the other side's response to each request", match: /^Finding the response/ },
    { id: "read-answer", label: "Read the answer", hint: "Reading their answer to the complaint, paragraph by paragraph", match: /^Read(ing)? the answer/ },
    { id: "ingest", label: "Read discovery documents", hint: "Reading discovery they served or answered", match: /^Reading discovery document/ },
    { id: "exhibits", label: "Read exhibits", hint: "Describing and indexing exhibits as they're added", match: /^(Indexing|Re-indexing) / },
    { id: "clerk", label: "Court filings and dates", hint: "Finding dates and case details in clerk filings", match: /^(Finding dates in|Reading case details in)/ },
    { id: "filings", label: "Check against filings", hint: "Checking the case against what was filed", match: /^Checking .* against (the filings|their t)/ },
    { id: "testimony", label: "Split testimony into facts", hint: "Turning what you said into atomic facts", match: /^(Split testimony|Tighten atomic facts)/ },
    { id: "board", label: "Suggest connections", hint: "The case board's suggested links", match: /^Suggesting connections/ },
    { id: "responses", label: "Discovery responses", hint: "Suggesting our responses and rating theirs", match: /^(Suggesting responses|Rating their response)/ },
    { id: "drafting", label: "Drafting documents", hint: "Motions, discovery, counts, letters and other drafts", match: /^(Drafting|Generating) / },
    { id: "brief", label: "Break down their brief", hint: "Reading their brief claim by claim", match: /^Break(ing)? down their brief/ },
    { id: "reread", label: "Re-read scanned pages", hint: "A model that can read images, for pages the OCR got wrong", match: /^Re-reading / },
    { id: "judge", label: "Judge's read", hint: "Reading a draft as a skeptical judge and as the other side", match: /^(Judge's read|Their likely opposition)/ },
    { id: "digests", label: "Page digests", hint: "The short summary kept for every page", match: /^Page digests/ },
    { id: "mock-trial", label: "Mock trial", hint: "The judge, lawyers, witnesses and jurors", match: /^Mock trial/ },
    { id: "plan", label: "Plan first", hint: "Writing the plan for a big job", match: /^Plan first/ }
  ];
  const IDS = new Set(JOBS.map(j => j.id));

  // What the test bench calls each feature it measures
  const BENCH = {
    "Read the answer": "read-answer", "Ingest discovery": "ingest", "Find clerk dates": "clerk", "Find response": "find",
    "Check against filings": "filings", "Break down their brief": "brief", "Motion builder": "drafting", "Mock trial judge": "mock-trial",
    "Agent tasks": "agent"
  };

  function jobOf(title, job = "") {
    if (job && IDS.has(job)) return job;
    const t = str(title).trim();
    const hit = JOBS.find(j => j.match.test(t));
    return hit ? hit.id : "";
  }

  function clean(map) {
    const out = {};
    if (!map || typeof map !== "object") return out;
    for (const [k, v] of Object.entries(map)) if (IDS.has(k) && str(v).trim()) out[k] = str(v).trim();
    return out;
  }

  function modelFor(map, title, job = "") {
    const id = jobOf(title, job);
    return id ? clean(map)[id] || "" : "";
  }

  function fromBench(feature) {
    return BENCH[str(feature).trim()] || "";
  }

  return { JOBS, jobOf, clean, modelFor, fromBench };
});
