// Equipment and property (#1071): add a tractor from the Records menu, log a service, see the next service in
// Deadlines, download the inventory, and mark it sold
const { test, expect, openApp } = require("./helpers");

test("equipment: add, log service, deadline, inventory CSV, sold", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); MatterType.set(caseData, "farm"); applyMatterType(); renderAll(); });
  await page.locator("details.menu[data-records-only] > summary").click();
  await page.locator(".menu-item", { hasText: "Equipment and property" }).click();
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".eq-empty")).toBeVisible();
  await dlg.locator("[data-eq-add]").click();
  await expect(dlg.locator("[role=alert]")).toContainText("Give it a name");
  await dlg.locator("[data-eq-name]").fill("Kubota tractor");
  await dlg.locator("[data-eq-kind]").selectOption("machinery");
  await dlg.locator("[data-eq-make]").fill("Kubota");
  await dlg.locator("[data-eq-model]").fill("M7-172");
  await dlg.locator("[data-eq-serial]").fill("KBT-0042");
  await dlg.locator("[data-eq-bought]").fill("2024-03-15");
  await dlg.locator("[data-eq-price]").fill("$98,500");
  await dlg.locator("[data-eq-from]").fill("Valley Equipment");
  await dlg.locator("[data-eq-every]").selectOption("6");
  await dlg.locator("[data-eq-add]").click();
  const row = dlg.locator(".eq-list > li");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("serial KBT-0042");
  await expect(row).toContainText("$98,500.00");
  await expect(row.locator(".eq-due")).toContainText("Service past due");

  await row.locator("[data-eq-toggle]").click();
  const today = await page.evaluate(() => DiscoveryResponse.todayIso());
  await row.locator("[data-log-text]").fill("Oil, filters and grease");
  await row.locator("[data-log-cost]").fill("312.40");
  await row.locator("[data-log-hours]").fill("1,250");
  await row.locator("[data-log-add]").click();
  await expect(row.locator(".eq-log tr")).toHaveCount(1);
  await expect(row).toContainText("Spent on upkeep: $312.40");
  await expect(row.locator(".eq-due")).toContainText("Next service");
  const next = await page.evaluate(() => Equipment.nextService(Equipment.list(caseData)[0]));
  expect(next > today).toBe(true);
  await expect(page.locator("#deadlinesList")).toContainText("Service due: Kubota tractor");

  const [dl] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-eq-csv]").click()]);
  expect(dl.suggestedFilename()).toBe("equipment-inventory.csv");
  const csv = require("fs").readFileSync(await dl.path(), "utf8");
  expect(csv).toContain(`Kubota tractor,Machinery,Kubota,M7-172,KBT-0042,2024-03-15,98500.00,Valley Equipment,,${today},${next},312.40`);
  await dlg.screenshot({ path: process.env.SHOT || "/dev/null" }).catch(() => {});

  await row.locator("[data-eq-gone]").click();
  await expect(row).toHaveClass(/is-gone/);
  await expect(page.locator("#deadlinesList")).not.toContainText("Kubota tractor");
});

test("the agent's equipment tool adds and logs", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    const ctx = { claimEdit: () => null, fail: e => ({ result: { error: e } }) };
    const t = AgentTools.get("equipment");
    const a = await t.run({ action: "add", name: "Hay barn", kind: "building", bought: "2020-05-01" }, ctx);
    await t.run({ action: "log", id: a.result.id, what: "inspection", text: "Roof checked", date: "2026-01-10" }, ctx);
    const bad = await t.run({ action: "log", id: "nope", text: "x" }, ctx);
    return { list: (await t.run({ action: "list" }, ctx)).result.inventory, bad: bad.result.error };
  });
  expect(out.list).toContain("Hay barn: Building or structure, bought 2020-05-01, 1 log entry");
  expect(out.bad).toContain("Use list");
});
