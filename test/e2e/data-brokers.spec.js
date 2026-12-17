// Data broker removal (#959): common sites, mark one listed, a screenshot as an exhibit, the request draft, agent tool.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("data brokers: sites, listing, screenshot, request, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDataBrokers(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Remove my info from people-search sites" });
  await dialog.getByLabel("State (two letters)").fill("co");
  await dialog.getByLabel("State (two letters)").blur();
  await expect(dialog.locator(".dbr-warn")).toContainText("CO has a consumer privacy law");
  await dialog.getByRole("button", { name: "Add the common people-search sites" }).click();
  await expect(dialog.locator(".dbr-entry")).toHaveCount(15);
  const spokeo = dialog.locator(".dbr-entry", { hasText: "Spokeo" });
  await spokeo.locator("summary").click();
  await spokeo.getByLabel("Home address").check();
  await expect(dialog.locator(".dbr-info")).toContainText("1 listed");
  await expect(spokeo.locator(".dbr-badge")).toContainText("Listed: ask to remove");
  await spokeo.getByLabel("Before screenshots for Spokeo").setInputFiles({ name: "spokeo.png", mimeType: "image/png", buffer: PNG });
  await expect(dialog.locator(".dbr-entry", { hasText: "Spokeo" }).locator(".dbr-shots")).not.toContainText("Before: none");
  const linked = await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.dataBroker?.site === "Spokeo" && x.dataBroker.which === "before").length);
  expect(linked).toBe(1);
  await dialog.locator(".dbr-entry", { hasText: "Spokeo" }).getByLabel("Removal asked on").fill("2026-12-01");
  await dialog.locator(".dbr-entry", { hasText: "Spokeo" }).getByLabel("Removal asked on").blur();
  await expect(dialog.locator(".dbr-entry", { hasText: "Spokeo" }).locator(".dbr-badge")).toContainText("Follow up if still listed 2027-01-15");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator(".dbr-entry", { hasText: "Spokeo" }).getByRole("button", { name: "Draft removal request" }).click();
  await expect(page.getByText('Drafted "Removal request: Spokeo"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("data_brokers");
    const r = await T.run({ add_sites: [{ site: "LocalSearch", shows: ["phone"], removedOn: "2026-12-02" }], update_site: { id: "B2", notListed: true }, draft: "log" }, ctx);
    return { n: r.result.record.sites.length, counts: r.result.counts, drafted: r.result.drafted, bad: (await T.run({ add_sites: [{ site: "Spokeo" }] }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "data-brokers").map(e => e.id).sort() };
  });
  expect(out).toEqual({ n: 16, counts: { unchecked: 13, clear: 1, listed: 0, asked: 1, removed: 1, back: 0 }, drafted: "People-search removal log", bad: "Spokeo is already on the list.", deadlines: ["dbr-follow-B1", "dbr-recheck-B16"] });
});
