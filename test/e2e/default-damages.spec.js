// Prove damages after a default (#768): an unproved item, who will testify, the hearing, and the papers
const { test, expect, openApp } = require("./helpers");

test("default damages proof packet", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.drafts = []; caseData.defaultHearing = {}; caseData.damages = { lines: [], interest: { rate: 0, from: "", to: "" } };
    Damages.addLine(caseData, { category: "Repair and replacement", description: "Fence repair", amount: "1200", cite: "Exhibit 2, Pg 1" });
    Damages.addLine(caseData, { category: "Out-of-pocket", description: "Rental car", amount: "300" });
    caseData.defaultPath = { entered: "2026-11-01" };
    renderAll(); openDefaultDamages();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".default-damages") });
  await expect(dlg.locator(".dd-warn")).toContainText("1 item has no exhibit or witness: Rental car");
  const who = dlg.locator("tr.dd-none [data-dd-who]");
  await who.fill("Pat Doe");
  await who.dispatchEvent("change");
  await expect(dlg.locator("tr.dd-testimony")).toHaveCount(1);
  await dlg.locator('[data-dd="appeared"]').check();
  await dlg.locator('[data-dd="on"]').fill("2030-01-20");
  await dlg.locator('[data-dd="on"]').dispatchEvent("change");
  await expect(dlg.locator(".dd-steps")).toContainText("Notice of the hearing sent");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the declaration" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.type === "damages-declaration"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.type === "damages-declaration").html)).toContain("Testimony of Pat Doe");
  const r = await page.evaluate(async () => AgentTools.get("default_damages").run({ draft: "judgment" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.drafted).toBe("Proposed Default Judgment");
  expect(r.result.total).toBe("$1,500.00");
});
