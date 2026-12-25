// The documents panel drawn as Cards, List, Grid or Pages, a wider panel, and a document's card opened in place.
const { test, expect, openApp } = require("./helpers");

test("documents as a list, a grid and pages; a tile opens its card; a jump to a document opens it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  const list = page.locator("#documentList");
  const total = await page.evaluate(() => DocumentList.items(caseData).length);
  const pages = await page.evaluate(() => DocumentList.items(caseData).reduce((n, i) => n + Math.max(1, i.pages), 0));
  await expect(list.locator(".exhibit-card")).toHaveCount(total);

  const bar = page.locator("#documentToolbar");
  await bar.getByRole("button", { name: "List", exact: true }).click();
  await expect(list.locator(".doc-row")).toHaveCount(total);
  await expect(list.locator(".exhibit-card")).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "-list.png" });
  // The name opens the full card under its line, and again closes it
  await list.locator(".doc-row .doc-tile-name").first().click();
  await expect(list.locator(".doc-open-card .exhibit-card")).toHaveCount(1);
  await expect(list.locator(".doc-row").first()).toHaveClass(/is-open/);
  await list.locator(".doc-row .doc-tile-name").first().click();
  await expect(list.locator(".doc-open-card")).toHaveCount(0);

  await bar.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(list.locator(".doc-tile")).toHaveCount(total);
  const narrow = await list.locator(".doc-tile").first().evaluate(el => el.getBoundingClientRect().width);
  await bar.getByLabel("Tile size").selectOption("s");
  expect(await list.locator(".doc-tile").first().evaluate(el => el.getBoundingClientRect().width)).toBeLessThan(narrow);
  await bar.getByLabel("Tile size").selectOption("m");
  const before = await page.locator("#sidebar-left").evaluate(el => el.getBoundingClientRect().width);
  await bar.getByRole("button", { name: "Wider" }).click();
  expect(await page.locator("#sidebar-left").evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(before + 100);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "-grid.png" });
  // A tile's picture opens the page full size
  await list.locator(".doc-tile-thumb [data-page-thumb]").first().click();
  await expect(page.locator("dialog.page-viewer")).toBeVisible();
  await page.keyboard.press("Escape");

  await bar.getByRole("button", { name: "Pages", exact: true }).click();
  await expect(list.locator(".doc-tile")).toHaveCount(pages);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "-pages.png" });

  // A jump to a document (a citation, a search result) opens its card, and the choice is kept for next time
  await page.evaluate(() => showDocumentKind("exhibit", 1));
  await expect(list.locator('.doc-open-card .exhibit-card[data-ref-kind="exhibit"][data-ref-index="1"]')).toHaveCount(1);
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true);
  await expect(list).toHaveAttribute("data-layout", "pages");
  await expect(page.locator("#app-container")).toHaveClass(/left-wide/);
  await bar.getByRole("button", { name: "Cards", exact: true }).click();
  await expect(list.locator(".exhibit-card")).toHaveCount(total);
});
