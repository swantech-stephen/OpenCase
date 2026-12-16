// Small claims (#519): new case → guided start ticks small claims → limit check → statement drafted → hearing kit
const { test, expect, openApp } = require("./helpers");

test("small claims: mode, limit, statement of claim, hearing kit", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "GA" };
    GuidedStart.apply(caseData, { smallClaims: true });
    CaseDocs.add(caseData, { name: "Receipt.pdf", pages: [{ rawText: "Deposit $900" }] }, "exhibit");
    const ex = CaseDocs.exhibits(caseData)[0];
    caseData.timeline = [{ date: "2026-02-01", event: "Signed the contract" }, { date: "2026-03-01", event: `Acme kept the $900 deposit #[${ex.id}]` }];
    Damages.addLine(caseData, { category: "Other", description: "Deposit not returned", amount: "$900.00" });
    People.add(caseData, { name: "Sam Lee", role: "Witness", notes: "Saw the contract signed" });
    renderAll();
  });
  await expect(page.locator("body")).toHaveClass(/small-claims-mode/);
  await expect(page.locator('.menu-item[onclick="openJurySelection()"]')).toBeHidden();
  await page.evaluate(() => openSmallClaims());
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".sc") });
  await expect(dlg.locator("[name=on]")).toBeChecked();
  await expect(dlg.locator(".sc-amount")).toContainText("within the Magistrate Court limit of $15,000.00");
  await dlg.locator("[name=limit]").fill("500");
  await dlg.locator("[name=limit]").dispatchEvent("change");
  await expect(dlg.locator(".sc-amount")).toHaveClass(/sc-over/);
  await dlg.locator("[name=limit]").fill("");
  await dlg.locator("[name=limit]").dispatchEvent("change");
  await expect(dlg.locator(".sc-statement")).toContainText("Jane Doe claims that Acme LLC owes $900.00.");
  await page.screenshot({ path: info.outputPath("sc-claim.png") });
  await dlg.getByRole("tab", { name: "Hearing kit" }).click();
  await expect(dlg.locator(".sc-ex li")).toHaveCount(1);
  await expect(dlg).toContainText("Sam Lee");
  await expect(dlg).toContainText("default judgment");
  await page.screenshot({ path: info.outputPath("sc-kit.png") });
  await dlg.getByRole("tab", { name: "Your claim" }).click();
  await dlg.getByRole("button", { name: "Draft the statement of claim" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "small-claim");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("STATEMENT OF CLAIM");
  expect(html).toContain("Deposit not returned: $900.00");
  const r = await page.evaluate(async () => AgentTools.get("small_claims_status").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.check.ok).toBe(true);
  await page.evaluate(async () => AgentTools.get("set_small_claims").run({ on: false }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  await expect(page.locator("body")).not.toHaveClass(/small-claims-mode/);
});
