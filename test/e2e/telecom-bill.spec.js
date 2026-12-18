// Phone, internet or cable bill dispute (#1001): promise, bills, equipment, outage, call, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("telecom bill: promo overcharge, returned equipment fee, outage, call, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTelecomBill(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Phone, internet or cable bill" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Provider", "NetCo");
  await fill("Promised price ($/month)", "50");
  await dialog.getByLabel("Bill month").fill("2099-10");
  await dialog.getByLabel("Billed", { exact: true }).fill("80");
  await dialog.getByLabel("Statement date").fill("2099-10-20");
  await dialog.locator('[data-tel-act="bill"]').click();
  await expect(dialog.locator(".tel-list").first()).toContainText("$30.00 above the promised price");
  await dialog.getByLabel("Equipment", { exact: true }).fill("Modem");
  await dialog.getByLabel("Returned", { exact: true }).fill("2099-10-05");
  await dialog.getByLabel("Fee charged").fill("120");
  await dialog.locator('[data-tel-act="equipment"]').click();
  await expect(dialog.locator(".tel-list").nth(1)).toContainText("fee after return");
  await dialog.getByLabel("From", { exact: true }).fill("2099-10-01");
  await dialog.getByLabel("To", { exact: true }).fill("2099-10-02");
  await dialog.locator('[data-tel-act="outage"]').click();
  await expect(dialog.locator(".tel-list").nth(2)).toContainText("no credit");
  await dialog.getByLabel("Call date").fill("2099-10-22");
  await dialog.getByLabel("Rep name").fill("Sam");
  await dialog.getByLabel("Reference number").fill("A77");
  await dialog.getByLabel("What they said").fill("Promised a credit next bill");
  await dialog.locator('[data-tel-act="call"]').click();
  await expect(dialog.locator(".tel-list").nth(3)).toContainText("(ref A77)");
  await expect(dialog.locator(".tel-total")).toContainText("$153.33");
  await dialog.getByLabel("Phone or internet bill documents").setInputFiles({ name: "bill.txt", mimeType: "text/plain", buffer: Buffer.from("October bill") });
  await expect(dialog.locator(".tel-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.telecomBill?.provider === "NetCo").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute to the provider" }).click();
  await expect(page.getByText("Drafted \"Billing dispute: NetCo\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("telecom_bill");
    const r = await T.run({ set: { disputedOn: "2099-10-25" }, add_bill: { month: "2099-11", billed: 80, statementOn: "2099-11-20" }, draft: "fcc" }, ctx);
    return { total: r.result.analysis.total, drafted: r.result.drafted, bad: (await T.run({ add_outage: { from: "today" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "telecom-bill").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ total: 18333, drafted: "FCC complaint: NetCo", bad: "from should be YYYY-MM-DD.", deadlines: [["tel-card", "2099-12-19"], ["tel-reply", "2099-11-24"]] });
});
