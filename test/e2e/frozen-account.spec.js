// Frozen payment app or account (#1059): account, hold, contacts, unauthorized transfer, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("frozen account: account, hold, contacts, transfers, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openFrozenAccount(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Frozen payment app or account" });
  for (const [l, v] of [["Provider", "PayFast"], ["Balance held ($)", "3240.50"], ["Hold period (days)", "180"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Frozen on").fill("2027-01-04"); await dialog.getByLabel("Frozen on").blur();
  await expect(dialog.locator(".fz-total")).toContainText("2027-07-03");
  await dialog.getByLabel("Contact date").fill("2027-01-05");
  await dialog.getByLabel("How").selectOption("phone");
  await dialog.getByLabel("Ticket number").fill("88121");
  await dialog.getByLabel("What they said").fill("Under review");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".fz-list").first()).toContainText("Phone #88121: Under review");
  await dialog.getByLabel("Transfer amount").fill("400");
  await dialog.getByLabel("Transfer to").fill("j.doe");
  await dialog.getByLabel("Statement date").fill("2027-01-31");
  await dialog.getByRole("button", { name: "Add transfer" }).click();
  await expect(dialog.locator(".fz-list").nth(1)).toContainText("report by 2027-04-01");
  await dialog.getByLabel("T1 reported on").fill("2027-02-05");
  await expect(dialog.locator(".fz-list").nth(1)).toContainText("answer by 2027-02-19");
  await dialog.getByLabel("Frozen account documents").setInputFiles({ name: "freeze-email.txt", mimeType: "text/plain", buffer: Buffer.from("Your account is limited") });
  await expect(dialog.locator(".fz-docs")).toContainText("Documents:");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand to release funds" }).click();
  await expect(page.getByText('Drafted "Demand to release funds: PayFast"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("frozen_account");
    const r = await T.run({ update_transfer: { id: "T1", creditedOn: "2027-02-12" }, draft: "cfpb" }, ctx);
    return { unauth: r.result.analysis.unauthorized, drafted: r.result.drafted, bad: (await T.run({ set: { kind: "piggy" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "frozen-account").map(e => e.id) };
  });
  expect(out).toEqual({ unauth: 0, drafted: "CFPB complaint: PayFast", bad: "kind is one of payment-app, bank, exchange, other.", ids: ["fz-hold-ends"] });
});
