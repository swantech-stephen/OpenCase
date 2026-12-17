// Defamation (#899): a statement, its time limit, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("defamation: statement, time limit, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openDefamation(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Defamation" });
  const set = async (k, v) => { const i = dialog.locator(`[data-dfm="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("speaker", "Jo Roe");
  await set("state", "GA");
  await dialog.getByLabel("Exact words").fill("Pat steals from clients");
  await dialog.getByLabel("Where it was published").fill("Facebook");
  await dialog.getByLabel("Date published").fill("2020-01-01");
  await dialog.getByLabel("Why it's false").fill("Never took anything");
  await dialog.getByRole("button", { name: "Add statement" }).click();
  await expect(dialog.locator(".dfm-stmt")).toContainText("time limit 2021-01-01");
  await expect(dialog.locator(".dfm-warn")).toContainText("past the 1-year limit");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: retraction demand" }).click();
  await expect(page.getByText('Drafted "Request to retract and remove false statements"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("defamation", { add_statements: [{ words: "Pat was fired for fraud", publishedOn: "2099-01-01" }], draft: "preserve", platform: "Facebook" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, n: r.result.record.statements.length, dl: DeadlineRules.list(caseData, { now: "2099-02-01" }).some(d => d.id.startsWith("dfm-limit-")) };
  });
  expect(out).toEqual({ drafted: "Request to preserve posts and account records", n: 2, dl: true });
});
