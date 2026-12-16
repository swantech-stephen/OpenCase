// Function Module: runBriefBreakdown (issue #271)
// Breaks down the other side's motion or brief (BriefBreakdown): the AI lists its claims, then one subagent per
// claim of fact looks through the record (DocBrowser) for whether it holds, and each claim of law goes through the
// citation check. Subagents run in the shared pool, as many at once as AI settings allow. The dialog's button and
// the agent's break_down_brief tool both call this.

/**
 * Resolves with the saved run { id, ref, title, at, claims }. `onProgress(text, run)` reports each step;
 * `outside` is true when called from inside a subagent (so its pool work doesn't wait for its own slot).
 */
window.runBriefBreakdown = async function runBriefBreakdown(ref, { onProgress = () => {}, outside = false, stopped = () => false } = {}) {
  const found = DocBrowser.find(caseData, ref);
  if (!found) throw new Error(`No document "${ref}" in the case.`);
  const briefPages = BriefBreakdown.pages(caseData, found.ref);
  if (!briefPages.some(p => p.text.trim())) throw new Error(`${found.ref} has no text to read. Run OCR on it first.`);
  const title = DocBrowser.titleOf(found.doc) || found.ref;
  const run = { id: `bb-${Date.now()}`, ref: found.ref, title, at: new Date().toISOString(), claims: [] };

  onProgress("Listing their claims…", run);
  const reply = await streamFetchJSON({
    model: MODEL_NAME,
    messages: BriefBreakdown.extractMessages(briefPages, { title }),
    temperature: 0.1,
    response_format: { type: "json_schema", json_schema: { name: "brief_claims", strict: true, schema: BriefBreakdown.EXTRACT_SCHEMA } }
  }, `Reading ${found.ref}`, { job: "brief" });
  run.claims = BriefBreakdown.acceptClaims(reply, briefPages);
  if (!run.claims.length) { BriefBreakdown.save(caseData, run); saveCaseState(); return run; }
  onProgress(`Found ${run.claims.length} claims. Checking each one…`, run);

  let done = 0;
  const tick = (claim) => { done++; onProgress(`Checked ${done} of ${run.claims.length}`, run, claim); };

  await Promise.all(run.claims.map(claim => {
    if (claim.type === "law") {
      return (async () => {
        const text = [claim.quote, ...claim.cites].join(" ");
        try {
          const check = await runCitationCheck(text);
          Object.assign(claim, BriefBreakdown.lawStatus(claim, check.findings));
          if (check.error && claim.status !== "citation") claim.note = `${claim.note} Case citations weren't looked up: ${check.error}`.trim();
        } catch (err) { Object.assign(claim, { status: "unchecked", note: err.message }); }
        tick(claim);
      })();
    }
    return agentPool.run(async job => {
      if (stopped()) { claim.note = "Stopped."; tick(claim); return; }
      claim.status = "checking";
      onProgress(`Checking: "${claim.quote.slice(0, 60)}…"`, run, claim);
      const prompt = BriefBreakdown.checkPrompt(claim, found.ref);
      try {
        const out = await browseDocuments({
          signal: job.signal,
          system: prompt.system,
          user: prompt.user,
          answer: { name: "give_verdict", description: "Gives whether the record supports the claim, with the record page and its words.", schema: BriefBreakdown.CHECK_SCHEMA },
          stopped,
          onStep: (text) => { claim.activity = text; onProgress(text, run, claim); }
        });
        Object.assign(claim, BriefBreakdown.acceptCheck(out.answer, out.read, found.ref));
      } catch (err) { Object.assign(claim, { status: "unchecked", note: err.message }); }
      delete claim.activity;
      tick(claim);
    }, { label: `Brief breakdown · ${claim.quote.slice(0, 40)}`, group: "brief-breakdown", outside, onStop: () => {} });
  }));

  BriefBreakdown.save(caseData, run);
  saveCaseState();
  return run;
};
