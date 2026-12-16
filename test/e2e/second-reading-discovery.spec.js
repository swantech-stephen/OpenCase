// Second reading on discovery ingest (#453): requests both models read the same way are confirmed; one read
// differently starts unticked, shows the other reading, and "Use this reading instead" puts it in the card.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("ingesting discovery read twice: confirmed, disagreed, and taking the second reading", async ({ page }) => {
  await fakeModel(page);
  const models = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format?.json_schema?.name !== "discovery_requests") return route.fallback();
    models.push(body.model);
    const checker = body.model === "checker-model";
    const out = { servedBy: "DEFENDANT", items: [
      { kind: "interrogatory", number: 1, text: "Identify every person who inspected the roof.", response: "", page: 1 },
      { kind: "interrogatory", number: 2, text: checker ? "State every date on which the roof leaked." : "State every date.", response: "", page: 1 }
    ] };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(out)) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.documents = [{ id: "Defendant's Interrogatories", tags: ["discovery"], pages: [
      { rawText: "DEFENDANT'S FIRST INTERROGATORIES TO PLAINTIFF\nIdentify every person who inspected the roof.\nState every date on which the roof leaked." }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(async () => {
    await fetchAiSettings();
    await saveAiSettings({ provider: "lmstudio", config: { ...aiSettings.config, lmstudio: { ...(aiSettings.config.lmstudio || {}), secondCheck: "on", checkModel: "checker-model" } }, keys: {}, removeKey: {} });
    window.aiAvailable = true;
  });
  await page.evaluate(() => { ingestDiscoveryDoc(0); });
  const cards = page.locator("dialog[open] .ingested-request");
  await expect(cards).toHaveCount(2, { timeout: 15_000 });
  expect(models).toContain("checker-model");
  await expect(cards.nth(0).locator(".ingest-check.is-agreed")).toContainText("Confirmed by 2 models");
  await expect(cards.nth(0).locator("input[data-ingest]")).toBeChecked();
  await expect(cards.nth(1).locator(".ingest-check.is-disagreed")).toContainText("The second reading disagrees");
  await expect(cards.nth(1).locator("input[data-ingest]")).not.toBeChecked();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await cards.nth(1).getByRole("button", { name: "Use this reading instead" }).click();
  await expect(cards.nth(1).locator('[data-f="text"]')).toHaveValue("State every date on which the roof leaked.");
  await expect(cards.nth(1).locator("input[data-ingest]")).toBeChecked();
  await page.locator("dialog[open]").getByRole("button", { name: "Add selected" }).click();
  await expect.poll(() => page.evaluate(() => caseData.interrogatories.map(i => i.text))).toEqual(["Identify every person who inspected the roof.", "State every date on which the roof leaked."]);
});
