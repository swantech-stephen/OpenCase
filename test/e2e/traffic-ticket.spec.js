// Traffic ticket (#854): the citation, choices, evidence, drafts, the link to Court fines, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("traffic ticket: record, choose, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openTrafficTicket(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Traffic ticket" });
  const set = async (k, v) => { const i = dialog.locator(`[data-trf="${k}"]`).first(); await i.fill(v); await i.dispatchEvent("change"); };
  await set("number", "A123456");
  await set("offense", "Speeding 52/35");
  await set("court", "Municipal Court");
  await set("courtDate", "2099-02-01");
  await expect(dialog.locator(".trf-due", { hasText: "2099-02-01" })).toBeVisible();
  await dialog.locator('[data-trf="choice"][value="notGuilty"]').check();
  await expect(dialog.locator(".trf-options li.trf-picked", { hasText: "Plead not guilty" })).toBeVisible();
  await dialog.locator('[data-trf="method"]').selectOption("radar");
  await dialog.locator('.trf-add [data-new="kind"]').selectOption("photo");
  await dialog.locator('.trf-add [data-new="note"]').fill("Speed limit sign behind a tree");
  await dialog.locator("[data-trf-add]").click();
  await expect(dialog.locator(".trf-list li", { hasText: "Speed limit sign behind a tree" })).toBeVisible();
  await expect(dialog.locator(".trf-warn", { hasText: "officer's records" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for the officer's records" }).click();
  await expect(page.getByText('Drafted "Request for discovery: traffic ticket"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Request for discovery: traffic ticket").html)).toContain("tuning-fork");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await set("missedOn", "2026-01-05");
  await expect(dialog.getByRole("button", { name: "Draft: motion to reset court date" })).toBeVisible();

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("traffic_ticket", { set: { fine: 185, points: 4, licenseStatus: "suspended", licenseReason: "fta" }, draft: "plea" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { fine: r.result.record.fine, drafted: r.result.drafted, fta: r.result.warnings.some(w => /failure-to-appear/.test(w)), dl: DeadlineRules.list(caseData, { now: "2098-01-01" }).some(d => d.id === "trf-court") };
  });
  expect(out).toEqual({ fine: 18500, drafted: "Plea of not guilty and request for trial", fta: true, dl: true });
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: /Court fines and fees/ }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Court fines and fees" })).toBeVisible();
});
