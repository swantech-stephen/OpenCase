// Spanish coverage (issue #353): on an empty case in Spanish, every tab and menu of the main screen has its text
// translated. untranslatedText() is the developer report; it fails this test with the list of what's missing.
const { test, expect, openApp } = require("./helpers");

// Names that are the same in both languages, or that name a case or a source in its own words
const KEEP = [/^(English|Español)$/, /^#[0-9a-f-]+$/, /^Count [IVXLC]+ – /, /^[A-Z]+-\d{6} – /, / de \d{4}$/, / v\. /, /^(Georgia|Florida|Alabama|Tennessee|California|Texas|Virginia)$/, /\b(Act|Rules?|Code)\b.*\(/];

const KEEP_RE = KEEP;

test("the main screen has no English left in Spanish", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#languageSelect", "es");
  const missing = new Map();
  const grab = async () => {
    for (const r of await page.evaluate(() => untranslatedText())) {
      if (!KEEP.some(re => re.test(r.text))) missing.set(r.text, r.where);
    }
  };
  await grab();
  const tabs = page.locator("[role=tab]");
  for (let i = 0; i < await tabs.count(); i++) {
    if (!(await tabs.nth(i).isVisible())) continue;
    await tabs.nth(i).click();
    await page.waitForTimeout(100);
    await grab();
  }
  const menus = page.locator("details.menu > summary, .toolbar details > summary");
  for (let i = 0; i < await menus.count(); i++) {
    const m = menus.nth(i);
    if (!(await m.isVisible())) continue;
    await m.click();
    await page.waitForTimeout(60);
    await grab();
    await m.click();
  }
  expect([...missing].map(([t, w]) => `${w}: ${t}`)).toEqual([]);

  // A case's own words stay as written; everything around them is translated
  await page.evaluate(() => loadSampleMatter("selfRepresented"));
  await page.waitForTimeout(400);
  const content = await page.evaluate(() => {
    const out = [];
    const walk = v => { if (typeof v === "string") out.push(v); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
    walk(caseData);
    return out.filter(s => s.length > 2);
  });
  const ours = t => content.some(c => c.includes(t)) || /^(Exhibit \d+(, Pg \d+)?|[A-Z]+-\d{6})$/.test(t);
  const left = (await page.evaluate(() => untranslatedText()))
    .filter(r => !KEEP_RE.some(re => re.test(r.text)) && !ours(r.text))
    .map(r => `${r.where}: ${r.text}`);
  expect(left).toEqual([]);
  await expect(page.locator(".timeline-event").first()).not.toBeEmpty();

  // Dates on the screen follow the language
  expect(await page.evaluate(() => formatDateTime("2026-12-03T15:00:00Z"))).toMatch(/dic/);
});
