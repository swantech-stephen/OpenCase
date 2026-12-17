// VA benefits decision review (#879): the decision, lanes, issues and evidence, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("VA decision review: lanes, issues, evidence, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openVaAppeal(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "VA benefits decision review" });
  const set = async (k, v) => { const i = dialog.locator(`[data-vaa="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("veteran", "Pat Lee");
  await set("decisionOn", "2099-02-01");
  await dialog.locator('[data-vaa="decisionBy"]').selectOption("hlr");
  await expect(dialog.locator('[data-vaa="lane"] option[value="hlr"]')).toHaveCount(0);
  await expect(dialog.locator(".vaa-due", { hasText: "File by 2100-02-01" })).toBeVisible();
  await dialog.locator('.vaa-add [data-new="issue"]').fill("Tinnitus");
  await dialog.getByRole("button", { name: "Add issue" }).click();
  await dialog.getByLabel("Add evidence for Tinnitus").selectOption("Medical opinion (nexus letter) linking the condition to service");
  await expect(dialog.locator(".vaa-chip", { hasText: "nexus letter" })).toBeVisible();
  await dialog.locator('[data-vaa="lane"]').selectOption("supplemental");
  await expect(dialog.locator(".vaa-lane", { hasText: "VA Form 20-0995" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: statement in support" }).click();
  await expect(page.getByText('Drafted "Statement in support of claim (VA)"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Statement in support of claim (VA)").html)).toContain("Tinnitus: Denied");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("va_appeal", { add: [{ issue: "Back condition", result: "low", rating: 10, wanted: 40 }], draft: "cfile" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { issues: r.result.record.issues.map(i => i.issue), rating: r.result.record.issues[1].rating, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-03-01" }).some(d => d.id === "va-effective") };
  });
  expect(out).toEqual({ issues: ["Tinnitus", "Back condition"], rating: "10", drafted: "Request for my VA claims file", dl: true });
});
