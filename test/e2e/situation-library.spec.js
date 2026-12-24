// Situations launcher: the tools for one kind of problem moved out of the Evidence menu into one searchable,
// topic-grouped dialog, with the case's own kind pinned; the menus are shorter and grouped under headings.
const { test, expect, openApp } = require("./helpers");

test("Situations lists the problem tools by topic, searches them and opens one", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); CaseKinds.set(caseData, "deposit"); renderAll(); });

  // The Evidence menu no longer holds a hundred situation tools
  const evidence = page.locator("#workspace details.menu", { has: page.locator("summary", { hasText: /^Evidence$/ }) });
  expect(await evidence.locator(".menu-item").count()).toBeLessThan(35);
  await expect(evidence.locator(".menu-item", { hasText: "Security deposit" })).toHaveCount(0);
  for (const menu of await page.locator("#workspace details.menu .menu-list").all()) {
    expect(await menu.locator(".menu-item").count()).toBeLessThan(70);
  }

  await page.evaluate(() => setPack("disputes", true));   // off on a new lawsuit until turned on (packs.spec.js)
  await page.locator("#situationsBtn").click();
  const dlg = page.locator("#situationLibrary");
  await expect(dlg).toBeVisible();
  await expect(page.locator("#situationSearch")).toBeFocused();
  await expect(dlg.locator(".slib-pinned")).toContainText("Your case: Security deposit");
  expect(await dlg.locator(".slib-item:visible").count()).toBeGreaterThan(100);
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  // A topic narrows the list
  await dlg.locator(".slib-topic-chip", { hasText: "Cars, tickets and travel" }).click();
  await expect(dlg.locator(".slib-topic:visible")).toHaveCount(1);
  await expect(dlg.locator(".slib-item:visible", { hasText: "Towed car" })).toBeVisible();
  await dlg.locator(".slib-topic-chip", { hasText: "All" }).click();

  // Search uses the tool's words too: "landlord kept" finds the deposit tool
  await page.locator("#situationSearch").fill("kept deposit");
  await expect(dlg.locator(".slib-item:visible").first()).toContainText("Security deposit");
  await page.locator("#situationSearch").fill("zzzz nothing");
  await expect(page.locator("#situationEmpty")).toBeVisible();

  // Enter opens the first match, and the launcher steps aside for its panel
  await page.locator("#situationSearch").fill("towed");
  await page.locator("#situationSearch").press("Enter");
  await expect(dlg).toBeHidden();
  await expect(page.locator("dialog.app-dialog[open]")).toContainText("Towed car");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // The pinned kind opens its own tool
  await page.evaluate(() => setPack("disputes", true));   // off on a new lawsuit until turned on (packs.spec.js)
  await page.locator("#situationsBtn").click();
  await dlg.locator(".slib-pinned button", { hasText: "Your case" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.locator("dialog.app-dialog[open]")).toContainText("Security deposit");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // The command palette still finds a situation tool
  await page.keyboard.press("Control+k");
  await page.locator(".command-palette-input").fill("towed car");
  await expect(page.locator(".command-palette-item").first()).toContainText("Towed car");
});

test("each wide toolbar menu has a filter box", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); renderAll(); });
  const menu = page.locator("#workspace details.menu", { has: page.locator("summary", { hasText: /^Motions & trial$/ }) });
  await menu.locator("summary").click();
  const input = menu.locator(".menu-filter-input");
  await expect(input).toBeVisible();
  const all = await menu.locator(".menu-item:visible").count();
  await input.fill("summary judgment");
  const some = await menu.locator(".menu-item:visible").count();
  expect(some).toBeGreaterThan(0);
  expect(some).toBeLessThan(all);
  await expect(menu.locator(".menu-heading:visible", { hasText: "At trial" })).toHaveCount(0);
  if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 });
  await input.fill("zzzz nothing");
  await expect(menu.locator(".menu-filter-empty")).toBeVisible();
  await input.press("Escape");
  await expect(input).toHaveValue("");
  await expect(menu).toHaveAttribute("open", "");
  await input.fill("case law");
  await input.press("Enter");
  await expect(menu).not.toHaveAttribute("open", "");
});
