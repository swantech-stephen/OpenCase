// Second reading on Read the answer (#453): each proposed change says whether a second model read the same thing;
// a disagreement starts unticked, shows the other reading, and the person can take it. The models are scripted.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("reading the answer twice: agreement is confirmed, a disagreement can be swapped in", async ({ page }) => {
  await fakeModel(page);
  const models = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    models.push(body.model);
    const checker = body.model === "checker-model";
    const out = { timeline: [
      { number: 1, status: "Admitted", quote: "Defendant admits it received the invoice on March 3.", page: 1 },
      checker ? { number: 2, status: "Admitted", quote: "Defendant admits the roof leaked in April.", page: 1 }
              : { number: 2, status: "Denied", quote: "Defendant denies the remaining allegations.", page: 1 }
    ], counts: [], generalDefenses: [] };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline = [
      { date: "2026-03-03", event: "Defendant received the invoice on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "2026-04-01", event: "The roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF" }
    ];
    caseData.documents = [{ id: "Answer", tags: ["answer"], pages: [{ rawText: "ANSWER\nDefendant admits it received the invoice on March 3. Defendant admits the roof leaked in April. Defendant denies the remaining allegations." }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(async () => {
    await fetchAiSettings();
    await saveAiSettings({ provider: "lmstudio", config: { ...aiSettings.config, lmstudio: { ...(aiSettings.config.lmstudio || {}), secondCheck: "on", checkModel: "checker-model" } }, keys: {}, removeKey: {} });
    window.aiAvailable = true;
  });
  await page.evaluate(() => { readTheAnswer(); });
  const review = page.locator("dialog[open] .ingest-review");
  await expect(review.locator(".ingest-change")).toHaveCount(2, { timeout: 15_000 });
  expect(models).toContain("checker-model");
  const first = review.locator(".ingest-change").nth(0);
  const second = review.locator(".ingest-change").nth(1);
  await expect(first.locator(".ingest-check.is-agreed")).toContainText("Confirmed by 2 models");
  await expect(first.locator("input[data-change]")).toBeChecked();
  await expect(second.locator(".ingest-check.is-disagreed")).toContainText("The second reading disagrees");
  await expect(second.locator("input[data-change]")).not.toBeChecked();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await second.getByRole("button", { name: "Use this reading instead" }).click();
  const swapped = review.locator(".ingest-change").nth(1);
  await expect(swapped).toContainText("You picked the second reading");
  await expect(swapped.locator("input[data-change]")).toBeChecked();
  await expect(review.locator(".ingest-count")).toHaveText("2 of 2 selected");
  await page.locator("dialog[open]").getByRole("button", { name: "Apply selected changes" }).click();
  await expect.poll(() => page.evaluate(() => caseData.timeline.map(t => t.status))).toEqual(["Admitted", "Admitted"]);
  expect(await page.evaluate(() => caseData.timeline[1].response)).toContain("roof leaked in April");
});
