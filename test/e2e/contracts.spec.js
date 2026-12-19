// Contracts (#1091): agreement, signed copy, found promises, obligations, late, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("contracts: signed copy, found promises, late, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openContracts(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Contracts" });
  await expect(dialog.locator(".kt-warn")).toContainText("Add an agreement");
  await dialog.getByLabel("Agreement name").fill("Hay supply");
  await dialog.getByLabel("Other party", { exact: true }).fill("Valley Co-op");
  await dialog.getByRole("button", { name: "Add agreement" }).click();
  await expect(dialog.locator(".kt-warn")).toContainText("attach the signed copy");
  await dialog.getByLabel("Signed copy").setInputFiles({ name: "hay-agreement.txt", mimeType: "text/plain", buffer: Buffer.from("Valley Co-op shall pay each invoice within thirty (30) days of delivery. The seller will deliver 200 bales no later than March 1, 2020.") });
  await expect(dialog.locator(".kt-copy")).toContainText("Signed copy:");
  await dialog.getByRole("button", { name: "Find promises in it" }).click();
  await expect(dialog.locator(".kt-found li")).toHaveCount(2);
  await dialog.getByLabel("Who promised 2").selectOption("us");
  await dialog.locator(".kt-found li").nth(1).getByRole("button", { name: "Add" }).click();
  await expect(dialog.locator(".kt-found li")).toHaveCount(1);
  await expect(dialog.locator(".kt-obs li.kt-late")).toHaveCount(1);
  await expect(dialog.locator(".kt-warn")).toContainText("We're behind on Hay supply");
  await dialog.getByLabel("What was promised").fill("Pay invoice 1042");
  await dialog.getByLabel("Due date").fill("2020-04-01");
  await dialog.getByLabel("Amount", { exact: true }).fill("1800");
  await dialog.getByRole("button", { name: "Add", exact: true }).last().click();
  await expect(dialog.locator(".kt-total")).toContainText("Past due to us: $1,800.00");
  await dialog.getByLabel("Done: The seller will deliver 200 bales no later than March 1, 2020.").check();
  await expect(dialog.locator(".kt-obs li.kt-late")).toHaveCount(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: notice of breach" }).click();
  await expect(page.getByText('Drafted "Notice of breach: Hay supply"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await expect(dialog.getByLabel("Notice of breach sent")).not.toHaveValue("");
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("contracts");
    const r = await T.run({ add: { title: "Tractor lease", party: "AgriLease", side: "vendor" }, add_obligation: { who: "us", what: "Monthly payment", due: "2099-01-10", amount: 650 } }, ctx);
    const f = await T.run({ find: "K1" }, ctx);
    return { added: r.result.added, weOwe: r.result.analysis.weOwe, found: f.result.found.length, bad: (await T.run({ find: "K2" }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "contract").map(e => e.id) };
  });
  expect(out.added).toBe("K2"); expect(out.weOwe).toBe(65000); expect(out.found).toBe(1);
  expect(out.bad).toBe("Attach the signed copy first (it needs readable text).");
  expect(out.ids).toContain("ct-O3");
});
