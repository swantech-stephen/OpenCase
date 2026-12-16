// Questions for you (#545): an agent asks instead of guessing, the same question from a second subagent is
// merged, the toolbar shows how many wait, and answering saves the answer and picks the work back up.
const { test, expect, openApp } = require("./helpers");

test("a subagent's question waits on Questions for you; answering saves it and resumes the work", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#questionsBtn")).toBeHidden();
  const asked = await page.evaluate(async () => {
    const ctx = title => ({ subagent: { title }, claimEdit: () => null, fail: e => ({ error: e }) });
    const tool = AgentTools.get("ask_user");
    const a = await tool.run({ question: "Whose handwriting is on Exhibit 4, Pg 2?", about: "Exhibit 4, Pg 2", choices: ["Mine", "The landlord's"], continue_with: "finish the suggested response to RFA 7" }, ctx("Subagent 1/2 · RFAs"));
    const b = await tool.run({ question: "Whose handwriting is on Exhibit 4 Pg 2", about: "Exhibit 4, Pg 2", choices: ["The property manager's"] }, ctx("Subagent 2/2 · Facts"));
    return { a: a.result, b: b.result };
  });
  expect(asked.a.queued).toBe(true);
  expect(asked.b.merged).toBe(true);
  await expect(page.locator("#questionsBtn")).toBeVisible();
  await expect(page.locator("#questionsBtn .uq-badge")).toHaveText("1");

  await page.evaluate(() => { window.sendQuickChatMessage = p => { window.__resumed = p; }; });
  await page.locator("#questionsBtn").click();
  const dlg = page.locator("dialog[open] .user-questions");
  const item = dlg.locator(".uq-item").first();
  await expect(item.locator(".uq-question")).toHaveText("Whose handwriting is on Exhibit 4, Pg 2?");
  await expect(item.locator(".uq-meta")).toContainText("asked 2 times");
  await expect(item.locator(".uq-choice")).toHaveText(["Mine", "The landlord's", "The property manager's"]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await item.locator(".uq-choice", { hasText: "The property manager's" }).click();
  await expect(item.locator(".uq-text")).toHaveValue("The property manager's");
  await item.locator(".uq-answer").click();

  await expect(dlg.locator(".uq-empty")).toBeVisible();
  await expect(page.locator("#questionsBtn")).toBeHidden();
  const saved = await page.evaluate(() => ({
    resumed: window.__resumed,
    statement: caseData.testimony.find(s => s.source === "questions"),
    note: Testimony.kept(caseData).map(n => n.text),
    again: null
  }));
  expect(saved.resumed).toContain("I answered your question \"Whose handwriting is on Exhibit 4, Pg 2?\" (about Exhibit 4, Pg 2): The property manager's");
  expect(saved.resumed).toContain("pick up where you stopped: finish the suggested response to RFA 7");
  expect(saved.statement.question).toBe("Whose handwriting is on Exhibit 4, Pg 2?");
  expect(saved.statement.text).toBe("The property manager's");
  expect(saved.note).toContain("Exhibit 4, Pg 2: Whose handwriting is on Exhibit 4, Pg 2? The property manager's");

  // Asked again later: the agent gets the answer back instead of a new question
  const again = await page.evaluate(() => AgentTools.get("ask_user").run({ question: "Whose handwriting is on Exhibit 4, Pg 2?", about: "Exhibit 4, Pg 2" }, { fail: e => ({ error: e }) }));
  expect(again.result.alreadyAnswered).toBe(true);
  expect(again.result.answer).toBe("The property manager's");
  await expect(page.locator("#questionsBtn")).toBeHidden();
});
