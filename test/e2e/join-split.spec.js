// Join or split cases (#681): a related case, the warnings, the motion to consolidate and the related-case notice,
// switching to sever, and the agent's consolidate_or_sever tool.
const { test, expect, openApp } = require("./helpers");

test("join or split: consolidate, notice, sever", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openJoinSplit(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Join or split cases" });
  await expect(dialog.locator(".js-warn", { hasText: "Add the related case" })).toBeVisible();
  for (const [k, v] of [["caption", "Doe v. Acme"], ["caseNumber", "26-CV-2"], ["court", "Somewhere Else Court"]]) await dialog.locator(`[data-js-new="${k}"]`).fill(v);
  await dialog.locator('[data-js-new="stage"]').selectOption("Ready for trial");
  await dialog.locator("[data-js-add]").click();
  await expect(dialog.locator(".js-related li")).toHaveCount(1);
  await expect(dialog.locator(".js-warn", { hasText: "transferred first" })).toBeVisible();
  await dialog.locator('[data-js="common"]').fill("Whether the levee failed\nWho maintained it");
  await dialog.locator('[data-js="common"]').dispatchEvent("change");
  await expect(dialog.locator(".js-warn", { hasText: "cases share" })).toHaveCount(0);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to consolidate"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to consolidate").html)).toContain("2. Who maintained it");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Draft notice of related case" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of related case"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.locator('input[name="js-kind"][value="sever"]').check();
  await expect(dialog.locator(".js-warn", { hasText: "Name the party or claim" })).toBeVisible();

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("consolidate_or_sever").run({ target: "the claims against Beta LLC", reasons: ["A separate contract."], draft: "motion" }, ctx);
  });
  expect(out.result.drafted.title).toBe("Motion to sever");
});
