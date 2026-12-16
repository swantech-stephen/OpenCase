// Bankruptcy stay (#531): record filing → banner and paused deadline → notice drafted → stay ended → deadline moved
const { test, expect, openApp } = require("./helpers");

test("bankruptcy pauses and resumes deadlines", async ({ page }, info) => {
  await openApp(page);
  const iso = n => { const d = new Date(Date.now() + n * 86400000); const p = x => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  await page.evaluate(({ served }) => {
    caseData.partyRole = "DEFENDANT";
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "US", complaintServedOn: served };
    renderAll(); openBankruptcy();
  }, { served: iso(-5) });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".bk") });
  await dlg.locator("[name=debtor]").fill("Jane Doe");
  await dlg.locator("[name=filedOn]").fill(iso(-1));
  await dlg.locator("[name=chapter]").selectOption("7");
  await dlg.locator("[name=number]").fill("26-12345");
  await dlg.getByRole("button", { name: "Record the filing" }).click();
  await expect(dlg.locator(".bk-active")).toContainText("1 deadline paused");
  await page.screenshot({ path: info.outputPath("bk.png") });
  await dlg.getByRole("button", { name: "Draft notice of the filing" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "bankruptcy-notice");
  expect(await page.evaluate(() => caseData.drafts[0].html)).toContain("Case No. 26-12345");
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); });
  await expect(page.locator(".bk-banner")).toContainText("Deadlines are paused");
  await page.evaluate(() => openBankruptcy());
  await dlg.locator('[name="endedOn-BK1"]').fill(iso(0));
  await dlg.getByRole("button", { name: "Record the stay ended" }).click();
  await expect(dlg).toContainText("Deadlines moved after the stay");
  const due = await page.evaluate(() => DeadlineRules.list(caseData).find(d => d.id === "answer").due);
  expect(due).toBe(iso(30));
  await expect(page.locator(".bk-banner")).toHaveCount(0);
  const r = await page.evaluate(async () => AgentTools.get("bankruptcy_stay").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.moved.length).toBe(1);
});
