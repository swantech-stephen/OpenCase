// Home inventory (#1107): add items, rooms, mark lost, print, copy to Property claim, agent tool.
const { test, expect, openApp } = require("./helpers");

test("home inventory: items, rooms, lost, print, property claim, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openHomeInventory(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Home inventory" });
  await dialog.getByLabel("Property address").fill("1 Oak Ln");
  await dialog.getByLabel("Property address").blur();
  await dialog.getByRole("button", { name: "Living room" }).click();
  await dialog.getByLabel("New item", { exact: true }).fill("55-inch TV");
  await dialog.getByLabel("New item price").fill("650");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog.locator(".hi-summary")).toContainText("1 item · $650.00 paid");
  await expect(dialog.locator(".hi-warn")).toContainText("55-inch TV: $500 or more with no serial number");
  await dialog.getByLabel("Serial for 55-inch TV").fill("SN123");
  await dialog.getByLabel("Serial for 55-inch TV").blur();
  await expect(dialog.locator(".hi-warn")).not.toContainText("no serial");
  await dialog.getByRole("button", { name: "Kitchen" }).click();
  await expect(dialog.locator(".hi-list")).toContainText("No items in this room yet.");
  await dialog.getByLabel("New item", { exact: true }).fill("Chairs");
  await dialog.getByLabel("New item price").fill("40");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await dialog.getByLabel("Qty for Chairs").fill("4");
  await dialog.getByLabel("Qty for Chairs").blur();
  await expect(dialog.locator(".hi-summary")).toContainText("5 items · $810.00 paid");
  await dialog.getByRole("button", { name: "All", exact: true }).click();
  await dialog.getByLabel("Lost or damaged").first().check();
  await expect(dialog.locator(".hi-summary")).toContainText("1 marked lost ($650.00)");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Copy lost items to Property claim" }).click();
  await expect(page.getByText("Copied 1 item to Property claim.")).toBeVisible();
  expect(await page.evaluate(() => PropertyClaim.read(caseData).items.map(x => x.what))).toEqual(["55-inch TV"]);
  await dialog.getByRole("button", { name: "Print items lost" }).click();
  await expect(page.getByText('Drafted "Inventory of items lost"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("home_inventory");
    const r = await T.run({ add: [{ room: "Office", what: "Laptop", price: 1200, lost: true }, { room: "Office", what: "Desk", price: 300 }], to_property_claim: true }, ctx);
    return { added: r.result.added, claim: PropertyClaim.read(caseData).items.length, bad: (await T.run({ add: [{ room: "x" }] }, ctx)).error };
  });
  expect(out.added).toEqual(["HI3", "HI4"]);
  expect(out.claim).toBe(2);
  expect(out.bad).toMatch(/what the item is/);
});
