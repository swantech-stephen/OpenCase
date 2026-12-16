// Resumable runs (#507): a Check against filings cut off by a reload is offered in the Subagents panel; resuming
// reads only the items it hadn't finished and keeps the findings it had. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("a check cut off by a reload resumes from the Subagents panel and skips what it finished", async ({ page }) => {
  await fakeModel(page);
  const seen = [];
  let hang = true;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format || body.response_format.json_schema?.name !== "filing_check") return route.fallback();
    const one = /Item: Request for admission No\. 1/.test(body.messages[1].content);
    seen.push(one ? 1 : 2);
    if (!one && hang) return; // the reload cuts this one off
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(one
      ? { request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" }
      : { request: { found: true, filed: "Admit that the roof leaked in April.", page: "Defendant's Responses, Pg 2" }, response: { found: true, filed: "Denied.", page: "Defendant's Responses, Pg 2" }, problem: "" })) }).catch(() => {});
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline = [
      { date: "", event: "Admit that you recieved Invoice #1042 on Mrch 3.", status: "Pending", response: "Admitted.", servedBy: "PLAINTIFF", number: 1 },
      { date: "", event: "Admit that the roof leaked in April.", status: "Pending", response: "Dnied (garbled)", servedBy: "PLAINTIFF", number: 2 }
    ];
    caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
      { rawText: "REQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
      { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Denied." }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
    runFilingCheck({ kinds: ["admissions"] });
  });
  // Item 1 finishes and is kept; item 2 is still being read when the page closes
  await page.waitForFunction(() => runJournal.active(caseStorageKey).some(e => e.kind === "check-filings" && e.done.length === 1), null, { timeout: 15_000 });
  await page.waitForTimeout(800); // the debounced save
  hang = false;
  seen.length = 0;
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true, null, { timeout: 15_000 });

  const panel = page.locator("#subagentPanel");
  await expect(panel.locator(".subagent-summary")).toContainText("1 cut off", { timeout: 10_000 });
  await panel.locator(".subagent-pill").click();
  await expect(panel.locator(".subagent-cut li")).toContainText("Check against filings · 1 done");
  if (process.env.SHOT) await panel.screenshot({ path: process.env.SHOT });
  await panel.getByRole("button", { name: "Resume" }).click();
  await page.waitForFunction(() => window.filingCheckState && !filingCheckState.running && filingCheckState.done === filingCheckState.total, null, { timeout: 15_000 });
  expect(seen).toEqual([2]); // only the unfinished item was read again
  const fixes = await page.evaluate(() => filingCheckFindings.map(f => [f.index, f.field]));
  expect(fixes).toContainEqual([0, "text"]);      // item 1's wording fix, kept from before the reload
  expect(fixes.some(([i]) => i === 1)).toBe(true); // item 2's, from the resumed read
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => runJournal.interrupted(caseStorageKey).length + runJournal.active(caseStorageKey).length)).toBe(0);
});
