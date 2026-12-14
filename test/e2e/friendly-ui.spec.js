// Easier workspace: the visible search button, hideable side panels, arrow keys in the menus, quieter exhibit cards
const { test, expect, openApp, fixture } = require("./helpers");

test("the search button finds tools by what they do, and the side panels hide and stay hidden", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem(SIDE_PANEL_KEY); startEmptyCase(); renderAll(); applySidePanels(); });

  // Search button opens the palette; a word only in a tool's description finds it
  await page.locator("#toolbarSearchBtn").click();
  const input = page.locator("#commandPalette input");
  await expect(input).toBeFocused();
  await input.fill("geotagged");
  await expect(page.locator("#commandPalette .command-palette-item.is-selected .command-palette-label")).toHaveText("Map");
  await expect(page.locator("#commandPalette .command-palette-item.is-selected .command-palette-detail")).toContainText("geotagged");
  await page.keyboard.press("Escape");
  await expect(page.locator("#commandPalette")).toBeHidden();

  // Hide both panels: each leaves a rail, and the workspace gets the width
  const before = await page.locator("#workspace").boundingBox();
  await page.getByRole("button", { name: "Hide the documents panel" }).click();
  await expect(page.locator("#dropZone")).toBeHidden();
  await expect(page.getByRole("button", { name: "Show the documents panel" })).toBeFocused();
  await page.getByRole("button", { name: "Hide the activity panel" }).click();
  const after = await page.locator("#workspace").boundingBox();
  expect(after.width).toBeGreaterThan(before.width + 400);

  // Remembered after a reload; the rail brings the panel back
  await page.reload();
  await expect(page.locator("#app-container")).toHaveClass(/left-collapsed/);
  await expect(page.locator("#app-container")).toHaveClass(/right-collapsed/);
  await page.getByRole("button", { name: "Show the documents panel" }).click();
  await expect(page.locator("#dropZone")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show the documents panel" })).toBeHidden();
  await page.evaluate(() => localStorage.removeItem(SIDE_PANEL_KEY));
});

test("toolbar menus move with the arrow keys, and exhibit cards keep their buttons' names", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); renderAll(); });
  await page.setInputFiles("#fileInput", [fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });

  const evidence = page.locator("#workspace details.menu", { has: page.locator("summary", { hasText: /^Evidence$/ }) });
  await evidence.locator("summary").click();
  const items = evidence.locator(".menu-item");
  await page.keyboard.press("ArrowDown");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(items.last()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(evidence).not.toHaveAttribute("open", "");

  // Icon-only buttons are still named for screen readers (and say what they do on hover)
  const card = page.locator('.exhibit-card[data-ref-index="0"]');
  for (const name of ["Move exhibit down", "Add a page", "Edit", "Delete"]) await expect(card.getByRole("button", { name, exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator("#documentList .exhibit-card.is-editing")).toBeVisible();
});
