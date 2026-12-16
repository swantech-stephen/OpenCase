// Second reading (#453): with it on, a second model reads what Find response found. Agreement shows "Confirmed by
// 2 models"; disagreement shows both readings and the person can pick the second. The models are scripted fakes.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.timeline = [
    { date: "", event: "Admit that you received Invoice #1042 on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF" }
  ];
  caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "REQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant lacks knowledge sufficient to admit or deny.\nREQUEST NO. 3: Admit the gutters were clogged.\nRESPONSE: Denied." }
  ] }];
  normalizeCaseData(); saveCaseState(); renderAll();
};

test("second reading: agreement is confirmed, disagreement shows both and the person picks", async ({ page }) => {
  await fakeModel(page);
  const models = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const user = String(body.messages[1].content).split("\n")[1] || "";
    const checker = body.model === "checker-model";
    models.push(body.model);
    const out = /Invoice #1042/.test(user)
      ? { found: true, response: "Admitted.", status: "Admitted", page: "Discovery 1, Pg 1", reason: "Request No. 1." }
      : checker
        ? { found: true, response: "Defendant lacks knowledge sufficient to admit or deny.", status: "Denied", page: "Discovery 1, Pg 2", reason: "Request No. 2." }
        : { found: true, response: "Denied.", status: "Denied", page: "Discovery 1, Pg 2", reason: "Request No. 2, I think." };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(setUp);
  // Saved like the AI settings' Save button does, so the server keeps it
  await page.evaluate(async () => {
    await fetchAiSettings();
    await saveAiSettings({ provider: "lmstudio", config: { ...aiSettings.config, lmstudio: { ...(aiSettings.config.lmstudio || {}), secondCheck: "on", checkModel: "checker-model" } }, keys: {}, removeKey: {} });
  });

  const rfa1 = page.locator("#timelineList .timeline-item", { hasText: "Invoice #1042" });
  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  await rfa1.getByRole("button", { name: "Find response" }).click();
  await rfa2.getByRole("button", { name: "Find response" }).click();
  await expect(rfa1.locator(".find-response-check.is-agreed")).toHaveText(/Confirmed by 2 models/, { timeout: 15_000 });
  const disagree = rfa2.locator(".find-response-check.is-disagreed");
  await expect(disagree).toContainText("The second reading disagrees", { timeout: 15_000 });
  await expect(disagree).toContainText("lacks knowledge sufficient");
  expect(models).toContain("checker-model");
  if (process.env.SHOT) await rfa2.screenshot({ path: process.env.SHOT });

  await disagree.getByRole("button", { name: "Use this reading instead" }).click();
  await expect(rfa2.locator(".find-response-text").first()).toHaveText("Defendant lacks knowledge sufficient to admit or deny.");
  await expect(rfa2.locator(".find-response-check")).toContainText("You picked the second reading");
  await rfa2.getByRole("button", { name: "Accept" }).first().click();
  expect(await page.evaluate(() => caseData.timeline[1].response)).toBe("Defendant lacks knowledge sufficient to admit or deny.");
});
