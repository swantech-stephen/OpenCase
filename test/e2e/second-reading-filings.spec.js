// Second reading on Check against filings (#453): fixes the checking model reads the same way say so; a fix it reads
// differently shows both, is left out of Accept all, and the person can take the second reading.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("check against filings read twice: confirmed, disagreed, and picking the second reading", async ({ page }) => {
  await fakeModel(page);
  const models = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format || body.response_format.json_schema?.name !== "filing_check") return route.fallback();
    models.push(body.model);
    const one = /Item: Request for admission No\. 1/.test(body.messages[1].content);
    const checker = body.model === "checker-model";
    const out = one
      ? { request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" }
      : { request: { found: false, filed: "", page: "" }, response: { found: true, filed: checker ? "Defendant objects as vague." : "Defendant objects as vague. Subject to the objection, denied.", page: "Defendant's Responses, Pg 2" }, problem: "" };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(out)) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline = [
      { date: "", event: "Admit that you recieved Invoice #1042 on Mrch 3.", status: "Admitted", response: "Admitted.", servedBy: "PLAINTIFF", number: 1 },
      { date: "", event: "Admit that the roof leaked in April.", status: "Pending", response: "Dnied (garbled)", servedBy: "PLAINTIFF", number: 2 }
    ];
    caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
      { rawText: "REQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
      { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the objection, denied." }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(async () => {
    await fetchAiSettings();
    await saveAiSettings({ provider: "lmstudio", config: { ...aiSettings.config, lmstudio: { ...(aiSettings.config.lmstudio || {}), secondCheck: "on", checkModel: "checker-model" } }, keys: {}, removeKey: {} });
  });
  await page.evaluate(() => { openFilingCheck({ rerun: true }); });
  const dlg = page.locator("dialog[open] .filing-check");
  await expect(dlg.locator(".filing-check-progress")).toContainText("Checked 2 items", { timeout: 20_000 });
  expect(models).toContain("checker-model");
  const wording = dlg.locator(".filing-check-item", { hasText: "Wording" });
  const response = dlg.locator(".filing-check-item", { hasText: "Dnied" });
  await expect(wording.locator(".ingest-check.is-agreed")).toContainText("Confirmed by 2 models");
  await expect(response.locator(".ingest-check.is-disagreed")).toContainText("The second reading disagrees");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  // Accept all leaves the disagreement for the person
  await page.locator("dialog[open]").getByRole("button", { name: "Accept all fixes" }).click();
  await expect.poll(() => page.evaluate(() => caseData.timeline[0].event)).toBe("Admit that you received Invoice #1042 on March 3.");
  expect(await page.evaluate(() => caseData.timeline[1].response)).toBe("Dnied (garbled)");
  await page.evaluate(() => { openFilingCheck({ rerun: false }); });
  const left = page.locator("dialog[open] .filing-check .filing-check-item", { hasText: "Dnied" });
  await left.getByRole("button", { name: "Use the second reading" }).click();
  await expect(left).toContainText("You picked the second reading");
  await left.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => page.evaluate(() => caseData.timeline[1].response)).toBe("Defendant objects as vague.");
});
