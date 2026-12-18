// Mobile home park (#999): lot, notices, utility bills, problems, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("mobile home park: notice, utility markup, problem, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openMobileHomePark(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Mobile home park" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Park name", "Pine Acres");
  await fill("Lot or space", "14");
  await fill("Lot rent ($/month)", "600");
  await fill("Notice required (days)", "90");
  await dialog.getByLabel("Notice kind").selectOption("rent");
  await dialog.getByLabel("Received", { exact: true }).fill("2099-11-01");
  await dialog.getByLabel("Effective", { exact: true }).fill("2100-01-01");
  await dialog.getByLabel("New amount").fill("675");
  await dialog.getByLabel("What the notice says").fill("Lot rent going up");
  await dialog.locator('[data-mhp-act="notice"]').click();
  await expect(dialog.locator(".mhp-list").first()).toContainText("short notice");
  await expect(dialog.locator(".mhp-warn")).toContainText("$75.00 a month (12.5%)");
  await dialog.getByLabel("Bill month").fill("2099-10");
  await dialog.getByLabel("Charged").fill("80");
  await dialog.getByLabel("Actual cost").fill("55");
  await dialog.locator('[data-mhp-act="bill"]').click();
  await expect(dialog.locator(".mhp-list").nth(1)).toContainText("$25.00 over");
  await dialog.getByLabel("Problem", { exact: true }).fill("Potholes on the main road");
  await dialog.getByLabel("Reported", { exact: true }).fill("2099-09-01");
  await dialog.locator('[data-mhp-act="problem"]').click();
  await expect(dialog.locator(".mhp-list").nth(2)).toContainText("Potholes on the main road");
  await dialog.getByLabel("Mobile home park documents").setInputFiles({ name: "rules.txt", mimeType: "text/plain", buffer: Buffer.from("Park rules") });
  await expect(dialog.locator(".mhp-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.mobileHomePark?.park === "Pine Acres").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Fixed today" }).click();
  await expect(dialog.locator(".mhp-list").nth(2)).toContainText("fixed ");
  await dialog.getByRole("button", { name: "Draft: object to a notice" }).click();
  await expect(page.getByText("Drafted \"Objection to Pine Acres's notice\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("mobile_home_park");
    const r = await T.run({ add_notice: { kind: "eviction", receivedOn: "2099-11-05", effectiveOn: "2100-02-05" }, draft: "agency" }, ctx);
    return { evictions: r.result.analysis.eviction.length, drafted: r.result.drafted, bad: (await T.run({ add_bill: { month: "soon", charged: 5 } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "mobile-home-park").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ evictions: 1, drafted: "Complaint about Pine Acres", bad: "month should be YYYY-MM.", deadlines: [["mhp-N1", "2100-01-01"], ["mhp-N2", "2100-02-05"]] });
});
