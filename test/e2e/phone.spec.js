// Phone-size layout (issue #95): nothing runs off the screen, the top bar doesn't cover the panels,
// menus open inside the screen and controls are big enough to tap.
const { test, expect, openApp } = require("./helpers");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("the workspace fits a phone screen", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("selfRepresented"));
  await page.waitForTimeout(500);

  expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(390);

  // Scrolled to the documents panel, the top bar no longer covers it
  await page.evaluate(() => document.getElementById("sidebar-left").scrollIntoView());
  const coverage = await page.evaluate(() => {
    const bar = document.querySelector(".app-bar").getBoundingClientRect();
    const panel = document.getElementById("sidebar-left").getBoundingClientRect();
    return { barBottom: bar.bottom, panelTop: panel.top };
  });
  expect(coverage.barBottom, "top bar is off screen once scrolled").toBeLessThanOrEqual(Math.max(0, coverage.panelTop));

  // The last menu (Demos) opens inside the screen
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".header-actions details.menu > summary").last().click();
  const menu = await page.locator("details.menu[open] > .menu-list").boundingBox();
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
  expect(menu.y + menu.height).toBeLessThanOrEqual(844);
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.querySelectorAll("details.menu").forEach(d => { d.open = false; }));

  // Buttons are at least 32px in both directions (links inside text are left out)
  const small = await page.evaluate(() => [...document.querySelectorAll("button, summary, select")]
    .filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== "hidden" && !e.closest("details:not([open]) .menu-list") && (r.width < 32 || r.height < 32); })
    .map(e => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
  expect(small, "controls too small to tap").toEqual([]);
});

test("the document editor's Done button is on screen on a phone", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("selfRepresented"));
  await page.waitForTimeout(300);
  await page.evaluate(() => generateLegalPleading());
  const done = page.locator("#pleadingModal .editor-header-actions .btn-primary");
  await expect(done).toBeVisible();
  const box = await done.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("inside a window, links and plain controls are big enough to tap", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); renderAll(); });
  for (const open of ["openSecurityDeposit", "openMoreTime", "openSmallClaims"]) {
    await page.evaluate(name => { window[name](); }, open);
    const dialog = page.locator("dialog.app-dialog[open]");
    await expect(dialog).toBeVisible();
    const small = await dialog.evaluate(el => [...el.querySelectorAll("button, select, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden])")]
      .filter(c => c.offsetWidth > 0 && c.getBoundingClientRect().height < 31.5)
      .map(c => `${c.tagName.toLowerCase()}.${c.className} ${Math.round(c.getBoundingClientRect().height)}px "${(c.textContent || c.placeholder || "").trim().slice(0, 30)}"`));
    expect(small, open).toEqual([]);
    await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  }
});
