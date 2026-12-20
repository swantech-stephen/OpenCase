// Tax forms received (#1200): read a W-2 and a 1099-NEC from exhibits, fix a box, confirm, the year's totals, the
// tax-time packet's row and the agent tool. No full ID number is kept.
const { test, expect, openApp } = require("./helpers");

const W2 = `Form W-2 Wage and Tax Statement 2025\na Employee's social security number 123-45-1111\nb Employer identification number (EIN) 12-3452222\nc Employer's name, address, and ZIP code\nAcme Farms LLC\ne Employee's first name and initial Last name\nJordan Sample\n1 Wages, tips, other compensation 38,450.00\n2 Federal income tax withheld 3,120.55`;
const NEC = `PAYER'S name, street address, city or town\nValley Grain Co-op\nPAYER'S TIN 98-7654321   RECIPIENT'S TIN ***-**-6789\nRECIPIENT'S name\nJordan Sample\nForm 1099-NEC  For calendar year 2025\n1 Nonemployee compensation\n$ 4,200.00`;

test("tax forms: read two, fix a box, confirm, totals, packet row, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([w2, nec]) => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "W2", userDescription: "My W-2", pages: [{ rawText: w2 }] }, { id: "NEC", userDescription: "Co-op 1099", pages: [{ rawText: nec }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openTaxForms();
  }, [W2, NEC]);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Tax forms received" });
  await dialog.getByRole("button", { name: "Read all 2 that look like tax forms" }).click();
  await expect(dialog.locator(".tf-item")).toHaveCount(2);
  await expect(dialog.locator(".tf-item:not(.is-open)")).toContainText("W-2 2025 · Acme Farms LLC");
  const nec = dialog.locator(".tf-item.is-open");
  await expect(nec).toContainText("1099-NEC");
  await expect(nec.locator("[data-tf-field=payerId4]")).toHaveValue("4321");
  await expect(nec.locator("[data-tf-field=recipientId4]")).toHaveValue("6789");
  await nec.getByLabel("Box 1 amount").fill("4250");
  await nec.getByLabel("Box 1 amount").blur();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator(".tf-item.is-open").getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Confirmed. It's listed in the tax-time packet.")).toBeVisible();
  await expect(dialog.locator(".tf-sum")).toContainText("1099-NEC × 1: box 1 $4,250.00");
  const saved = await page.evaluate(() => JSON.stringify(caseData.taxForms));
  expect(saved).not.toContain("123-45-1111");
  expect(saved).not.toContain("3452222");
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.evaluate(() => { openTaxPacket(); });
  const packet = page.locator("dialog.app-dialog", { hasText: "Tax-time packet" });
  await packet.getByLabel("Year").selectOption("2025");
  await expect(packet.locator(".tp-table")).toContainText("1099-NEC × 1 · 1 to check");
  await expect(packet.locator(".tp-missing")).toContainText("1 tax form was read but not checked");
  await packet.getByRole("button", { name: "Close" }).click();
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }), inPool: false }, T = AgentTools.get("tax_forms");
    const w = TaxForms.list(caseData).find(f => f.form === "W-2");
    const r = await T.run({ set_box: { id: w.id, box: "2", amount: "3,200.00" }, confirm: w.id, year: "2025" }, ctx);
    return { totals: r.result.totals.map(t => `${t.form}:${t.boxes.join("|")}`), to_check: r.result.to_check };
  });
  expect(out.to_check).toBe(0);
  expect(out.totals[0]).toBe("W-2:box 1 Wages, tips, other compensation: $38,450.00|box 2 Federal income tax withheld: $3,200.00");
});
