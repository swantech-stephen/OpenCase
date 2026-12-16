// Learn from my choices (#508): an accepted Find response suggestion goes with the next similar request as an
// example and a dismissed one as a mistake to avoid; AI settings can turn it off and shows the acceptance rate.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("accepted and dismissed suggestions become examples for the next request", async ({ page }) => {
  await fakeModel(page);
  const prompts = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const user = String(body.messages[1] && body.messages[1].content || "");
    if (/Invoice #1043/.test(user)) prompts.push(body.messages[0].content);
    const out = /Invoice #1042/.test(user)
      ? { found: true, response: "Admitted.", status: "Admitted", page: "Defendant's Responses, Pg 1", reason: "Request No. 1." }
      : /roof leaked/.test(user)
        ? { found: true, response: "Plaintiff admits the roof leaked.", status: "Admitted", page: "Defendant's Responses, Pg 2", reason: "Wrong side's response." }
        : { found: true, response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 3", reason: "Request No. 3." };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline = [
      { date: "", event: "Admit that you received Invoice #1042 on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "", event: "Admit that the roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "", event: "Admit that you received Invoice #1043 on March 9.", status: "Pending", servedBy: "PLAINTIFF" }
    ];
    caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
      { rawText: "REQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
      { rawText: "PLAINTIFF'S RESPONSES\nREQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Plaintiff admits the roof leaked." },
      { rawText: "REQUEST NO. 3: Admit that you received Invoice #1043 on March 9.\nRESPONSE: Denied." }
    ] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  const row = text => page.locator("#timelineList .timeline-item", { hasText: text });
  await row("Invoice #1042").getByRole("button", { name: "Find response" }).click();
  await expect(row("Invoice #1042").locator(".find-response.is-found")).toBeVisible({ timeout: 10_000 });
  await row("Invoice #1042").getByRole("button", { name: "Accept" }).click();
  await row("roof leaked").getByRole("button", { name: "Find response" }).click();
  await expect(row("roof leaked").locator(".find-response.is-found")).toBeVisible({ timeout: 10_000 });
  await row("roof leaked").getByRole("button", { name: "Dismiss" }).click();

  await row("Invoice #1043").getByRole("button", { name: "Find response" }).click();
  await expect(row("Invoice #1043").locator(".find-response.is-found")).toBeVisible({ timeout: 10_000 });
  expect(prompts.length).toBeGreaterThan(0);
  const last = prompts[prompts.length - 1];
  expect(last).toContain("Earlier in this case the user accepted these answers");
  expect(last).toContain('"Admit that you received Invoice #1042 on March 3." → answer: "Admitted."');
  expect(last).toContain("Don't make the same mistake");
  expect(last).toContain("Plaintiff admits the roof leaked.");

  // Turned off: the next request goes without examples
  await row("Invoice #1043").getByRole("button", { name: "Dismiss" }).click();
  await page.evaluate(() => setLearnFromChoices(false));
  prompts.length = 0;
  await row("Invoice #1043").getByRole("button", { name: "Find response" }).click();
  await expect(row("Invoice #1043").locator(".find-response.is-found")).toBeVisible({ timeout: 10_000 });
  expect(prompts.every(p => !p.includes("accepted these answers"))).toBe(true);

  // AI settings shows the rate, and can forget
  await page.evaluate(() => { setLearnFromChoices(true); openAiSettings(); });
  const learn = page.locator("#aiLearn");
  await learn.locator("summary").click();
  await expect(learn.locator("#aiLearnOn")).toBeChecked();
  await expect(learn.locator(".ai-learn-table tbody tr")).toContainText("Find response");
  await expect(learn.locator(".ai-learn-table tbody tr")).toContainText("33%");
  if (process.env.SHOT) await learn.screenshot({ path: process.env.SHOT });
  await learn.getByRole("button", { name: "Forget this case's choices" }).click();
  await expect(learn).toContainText("No suggestions accepted or dismissed in this case yet.");
});
