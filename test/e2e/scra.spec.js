// Servicemember protections (#873): service dates, matters, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("SCRA: service dates, matters, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openScra(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Servicemember protections (SCRA)" });
  const set = async (k, v) => { const i = dialog.locator(`[data-scra="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("member", "Pat Lee");
  await dialog.locator('[data-scra="branch"]').selectOption("Army");
  await dialog.locator('[data-scra="status"]').selectOption("active");
  await set("activeFrom", "2098-01-15");
  await set("activeTo", "2099-06-30");
  await dialog.locator('.scra-add [data-new="kind"]').selectOption("interest");
  await dialog.locator('.scra-add [data-new="party"]').fill("Acme Auto Finance");
  await dialog.locator('.scra-add [data-new="detail"]').fill("Car loan 1234");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await dialog.locator('[data-scra-m="before"]').check();
  await expect(dialog.locator(".scra-due", { hasText: "Ask for 6% by 2099-12-27" })).toBeVisible();
  await expect(dialog.locator(".scra-warn", { hasText: "50 U.S.C. § 3937" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator(".scra-list li").getByRole("button", { name: "Draft" }).click();
  await expect(page.getByText('Drafted "Request for 6% interest rate (SCRA)"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Request for 6% interest rate (SCRA)").html)).toContain("Acme Auto Finance");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("scra", { add: [{ kind: "lease", party: "Oak Apts", sentOn: "2099-05-10" }], draft: "lease" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { lease: r.result.dates.leaseEnds, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-01" }).filter(d => d.kind === "scra").map(d => d.id).sort() };
  });
  expect(out).toEqual({ lease: "2099-07-01", drafted: "Notice of lease termination (SCRA)", dl: ["scra-interest", "scra-lease"] });
  await expect(dialog.getByRole("button", { name: "Set aside a default" })).toBeVisible();
});
