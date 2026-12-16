// Questions for you (#545): an agent asks instead of guessing, the toolbar counts it, the person answers,
// the answer is saved on My statements and comes back at once when asked again
const { test, expect, openApp } = require("./helpers");

test("questions for you: asked by the agent, answered, saved and not asked again", async ({ page }, info) => {
  await openApp(page);
  await expect(page.locator("#userQuestionsBtn")).toBeHidden();
  const first = await page.evaluate(() => AgentTools.get("ask_user").run(
    { question: "Whose phone number is 555-0100 in Exhibit 10?", about: "Exhibit 10", choices: ["Mine", "My landlord's"] },
    { subagent: { title: "Read the texts" }, fail: e => ({ error: e }) }));
  expect(first.result.queued).toBe(true);
  await page.evaluate(() => AgentTools.get("ask_user").run({ question: "When did the landlord change the locks?", about: "Fact 4" }, { fail: e => ({ error: e }) }));
  await expect(page.locator("#userQuestionsBtn")).toBeVisible();
  await expect(page.locator("#userQuestionsBtn .uq-count")).toHaveText("2");

  await page.locator("#userQuestionsBtn").click();
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".uq") });
  await expect(dlg.locator(".uq-q")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("questions.png") });
  const q1 = dlg.locator('.uq-q[data-q="Q1"]');
  await q1.getByRole("button", { name: "My landlord's" }).click();
  await expect(q1.locator("textarea")).toHaveValue("My landlord's");
  await q1.locator("textarea").fill("My landlord's work phone");
  await q1.getByRole("button", { name: "Answer" }).click();
  await expect(dlg.locator(".uq-q")).toHaveCount(1);
  await expect(dlg.locator(".uq-done")).toContainText("My landlord's work phone");
  await expect(page.locator("#userQuestionsBtn .uq-count")).toHaveText("1");

  const saved = await page.evaluate(() => Testimony.all(caseData).map(s => s.text).join("\n"));
  expect(saved).toContain("My landlord's work phone");
  const again = await page.evaluate(() => AgentTools.get("ask_user").run({ question: "whose phone number is 555-0100 in exhibit 10", about: "Exhibit 10" }, { fail: e => ({ error: e }) }));
  expect(again.result.answered).toBe(true);
  expect(again.result.answer).toBe("My landlord's work phone");
  expect(await page.evaluate(() => buildCaseChatContext({ query: "phone" }))).toContain("THE USER'S ANSWERS TO YOUR QUESTIONS");

  await dlg.locator('.uq-q[data-q="Q2"]').getByRole("button", { name: "Skip" }).click();
  await expect(dlg.locator(".uq-none")).toBeVisible();
  await expect(page.locator("#userQuestionsBtn .uq-count")).toBeHidden();
});
