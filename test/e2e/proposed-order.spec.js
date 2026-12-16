// Proposed order with every motion (#479): button on a motion draft, the relief carried over, the agent tool.
const { test, expect, openApp } = require("./helpers");

test("a motion draft gets its proposed order", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    createDraft("motion", "Motion to Compel Discovery",
      "<p>Plaintiff moves to compel.</p><p>WHEREFORE, Plaintiff asks the Court to order Defendant to produce the requested documents within 14 days.</p><p>Respectfully submitted,</p><p>/s/ Pat Doe</p>");
  });
  await page.keyboard.press("Escape");
  const btn = page.locator("#draftsList [data-proposed-order]");
  await expect(btn).toHaveCount(1);
  await btn.click();
  await page.keyboard.press("Escape");
  const d = await page.evaluate(() => caseData.drafts.find(x => /^Proposed Order on /.test(x.title)));
  expect(d.title).toBe("Proposed Order on Motion to Compel Discovery");
  expect(d.html).toContain("produce the requested documents within 14 days");
  expect(d.html).toContain("GRANTED");
  expect(d.html).not.toMatch(/,\s*,/);
  const motion = await page.evaluate(() => caseData.drafts.find(x => x.title === "Motion to Compel Discovery").id);
  expect(d.forDraft).toBe(motion);
  await expect(page.locator("#draftsList [data-proposed-order]")).toHaveCount(0);

  const out = await page.evaluate(() => AgentTools.get("draft_proposed_order").run({ motion: "Motion to Compel" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(JSON.stringify(out)).toMatch(/already|existed|Proposed Order/i);
  expect(await page.evaluate(() => caseData.drafts.filter(x => /^Proposed Order on /.test(x.title)).length)).toBe(1);
});
