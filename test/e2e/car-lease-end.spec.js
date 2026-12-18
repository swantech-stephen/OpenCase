// Car lease end charges (#1021): mileage check, flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("car lease end: mileage overbilled and normal wear flagged, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCarLeaseEnd(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Car lease end charges" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Lessor", "AutoFin");
  await fill("Miles allowed (whole lease)", "36000");
  await fill("Rate per extra mile ($)", "0.25");
  await fill("Odometer at start", "10");
  await fill("Odometer at return", "37010");
  await expect(dialog.locator(".cln-total")).toContainText("1,000 over: $250.00");
  await dialog.locator("#clnKind").selectOption("mileage");
  await dialog.getByLabel("Charge amount").fill("500");
  await dialog.locator('[data-cln-act="charge"]').click();
  await expect(dialog.locator(".cln-total")).toContainText("mileage overbilled");
  await dialog.locator("#clnKind").selectOption("wear");
  await dialog.getByLabel("What the charge is for").fill("Door ding");
  await dialog.getByLabel("Charge amount").fill("300");
  await dialog.locator('[data-cln-act="charge"]').click();
  await dialog.locator('[data-cln-id="C2"][data-cln-field="inGuide"]').selectOption("yes");
  await expect(dialog.locator(".cln-list li").nth(1)).toContainText("normal wear");
  await expect(dialog.locator(".cln-list li").nth(1)).toContainText("no photo");
  await dialog.getByLabel("Lease documents").setInputFiles({ name: "bill.txt", mimeType: "text/plain", buffer: Buffer.from("Bill") });
  await expect(dialog.locator(".cln-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.carLeaseEnd?.lessor === "AutoFin").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute the charges" }).click();
  await expect(page.getByText("Drafted \"Lease-end charge dispute: AutoFin\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("car_lease_end");
    const r = await T.run({ set: { stayed: true, billOn: "2099-01-01" }, add_charge: { kind: "disposition", amount: 395 }, draft: "report" }, ctx);
    return { waive: r.result.analysis.dispoWaive, drafted: r.result.drafted, bad: (await T.run({ add_charge: { amount: 1, kind: "vibes" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "car-lease-end").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ waive: ["C3"], drafted: "Inspection report request: AutoFin", bad: expect.stringMatching(/kind is one of/), deadlines: [["cln-dispute", "2099-01-31"]] });
});
