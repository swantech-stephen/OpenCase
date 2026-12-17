// Subpoena someone in another state (#760): the button shows for an out-of-state recipient, the UIDDA steps, the clerk letter
const { test, expect, openApp } = require("./helpers");

test("subpoena someone in another state", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), jurisdiction: "GA" };
    caseData.subpoenas = []; caseData.drafts = [];
    Subpoenas.add(caseData, { recipient: "Big Bank", address: "1 Main St, Charlotte, NC 28202", kind: "documents", items: "Statements" });
    Subpoenas.add(caseData, { recipient: "Local Co", address: "Atlanta, GA 30303", kind: "documents", items: "Invoices" });
    renderAll(); openSubpoenas();
  });
  await expect(page.locator(".sp-entry", { hasText: "Local Co" }).getByRole("button", { name: "Another state" })).toHaveCount(0);
  await page.locator(".sp-entry", { hasText: "Big Bank" }).getByRole("button", { name: "Another state" }).click();
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".out-of-state-subpoena") });
  await expect(dlg.locator(".os-head")).toContainText("North Carolina");
  await dlg.locator('[data-os="county"]').fill("Mecklenburg");
  await dlg.locator('[data-os="county"]').dispatchEvent("change");
  await dlg.locator('[data-os="uidda"]').selectOption("yes");
  await expect(dlg.locator(".os-steps li.is-done")).toHaveCount(1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the letter to their clerk" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.type === "letter"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.type === "letter").html)).toContain("Mecklenburg County, North Carolina");
  const r = await page.evaluate(async () => AgentTools.get("out_of_state_subpoena").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.crossing.map(x => x.recipient)).toEqual(["Big Bank"]);
});
