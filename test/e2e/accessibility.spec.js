// Accessibility (issue #98): axe-core over the main screens, in the light and dark themes.
// A screen fails on any WCAG 2.1 A or AA violation axe finds.
const AxeBuilder = require("@axe-core/playwright").default;
const { test, expect, openApp } = require("./helpers");

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function violations(page, include) {
  const builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder.include(include);
  const { violations } = await builder.analyze();
  return violations.map(v => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes.slice(0, 3).map(n => n.target.join(" ")).join(" | ")}`);
}

for (const theme of ["light", "dark"]) {
  test(`workspace screens have no axe violations (${theme} theme)`, async ({ page }) => {
    await openApp(page);
    await page.evaluate(async theme => { applyTheme(theme); await loadSampleMatter("selfRepresented"); }, theme);
    await page.waitForTimeout(600);
    const found = {};
    found.workspace = await violations(page);

    await page.click("[data-page-view] >> nth=0");
    await page.waitForSelector("dialog[open]");
    found.pageViewer = await violations(page, "dialog[open]");
    await page.keyboard.press("Escape");

    await page.click("#documentList .doc-tag-standard >> nth=0");
    await page.waitForSelector("dialog[open]");
    found.dialog = await violations(page, "dialog[open]");
    await page.keyboard.press("Escape");

    await page.evaluate(() => { document.getElementById("chatLauncher").classList.remove("hidden"); toggleChatWidget(); });
    await page.waitForTimeout(300);
    found.chat = await violations(page, "#chatWidgetPanel");

    expect(found).toEqual({ workspace: [], pageViewer: [], dialog: [], chat: [] });
  });

  test(`login and sales pages have no axe violations (${theme} theme)`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: theme });
    const page = await context.newPage();
    const found = {};
    for (const [name, url] of [["sales", "/"], ["login", "/login.html"]]) {
      await page.goto(url);
      await page.evaluate(theme => { try { localStorage.setItem("opencase-theme", theme); } catch {} }, theme);
      await page.reload();
      found[name] = await violations(page);
    }
    await context.close();
    expect(found).toEqual({ sales: [], login: [] });
  });
}
