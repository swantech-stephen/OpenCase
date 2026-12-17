// Licensing board complaint (#931): who, events copied from the chronology, exhibits, status, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("board complaint: chronology, attachments, status, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openBoardComplaint(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Licensing board complaint" });
  await dialog.getByLabel("Their name").fill("B. B. Wolf");
  await dialog.getByLabel("License number").fill("CBC-1234");
  await dialog.getByLabel("State (two letters)").fill("GA");
  await expect(dialog.locator(".lbc-info")).toContainText("State contractors licensing board");
  await expect(dialog.locator(".lbc-info")).toContainText("recovery fund");
  await dialog.getByRole("button", { name: "Copy from the chronology" }).click();
  await expect(page.getByText(/Copied \d+ entr/)).toBeVisible();
  const n = await dialog.locator("ol.lbc-list li").count();
  expect(n).toBeGreaterThan(0);
  await dialog.getByLabel("What happened", { exact: true }).fill("Never pulled a permit");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator("ol.lbc-list li")).toHaveCount(n + 1);
  await dialog.locator(".lbc-ex input[type=checkbox]").first().check();
  await dialog.getByLabel("Status date").fill("2099-03-01");
  await dialog.getByRole("button", { name: "Add status" }).click();
  await expect(dialog.locator(".lbc-info")).toContainText("ask for an update by 2099-04-30");
  await expect(dialog.getByLabel("Their name")).toHaveValue("B. B. Wolf");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: the complaint" }).click();
  await expect(page.getByText('Drafted "Licensing board complaint"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("board_complaint", { set: { profession: "dealer" }, attach: ["Exhibit 2"], draft: "fund" }, ctx);
    return { attached: r.result.record.attachments.length, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-03-02" }).some(x => x.id === "lbc-follow") };
  });
  expect(out).toEqual({ attached: 2, drafted: "Recovery fund or bond claim", dl: true });
});
