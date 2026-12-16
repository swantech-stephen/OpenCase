// Objections to their exhibits (#481): paste their list, link one to a case exhibit, tick an objection (the
// suggested reason fills in), draft the written objections, hand the rest to the motion in limine; agent tools.
const { test, expect, openApp } = require("./helpers");

test("objections to their exhibits: list, suggestions, tick, draft, limine and the agent tools", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openExhibitObjections(); });
  const dlg = page.locator(".app-dialog", { hasText: "Objections to their exhibits" }).last();
  await dlg.locator("[data-paste]").fill("DEFENDANT'S EXHIBIT LIST\nD-1 Text messages with the wolf\nD-2 Photo of the brick house");
  await dlg.locator("[data-add]").click();
  await expect(dlg.locator(".xo-row")).toHaveCount(2);
  await expect(dlg.locator(".xo-summary")).toContainText("2 exhibits, 0 objections");
  const first = dlg.locator(".xo-row").first();
  await expect(first.locator(".xo-ground.is-strong")).toHaveCount(2); // authentication, hearsay
  await first.locator('[data-on="hearsay"]').check();
  await expect(dlg.locator(".xo-row").first().locator('[data-reason="hearsay"]')).toHaveValue(/holds statements/);
  await expect(dlg.locator(".xo-summary")).toContainText("1 objection ticked on 1");
  if (process.env.XO_SHOT) await dlg.screenshot({ path: process.env.XO_SHOT });

  await dlg.locator("[data-draft]").click();
  await page.keyboard.press("Escape");
  const d = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html }));
  expect(d.title).toMatch(/^Objections to (Defendant|Plaintiff)'s Exhibit List$/);
  expect(d.html).toContain("Exhibit D-1");
  expect(d.html).toContain("Objection: Hearsay");
  expect(d.html).not.toContain("D-2");

  await page.evaluate(() => { openExhibitObjections(); });
  const dlg2 = page.locator(".app-dialog", { hasText: "Objections to their exhibits" }).last();
  await dlg2.locator("[data-limine]").click();
  const mb = page.locator(".app-dialog", { hasText: "Motion builder" }).last();
  await expect(mb.locator("[data-mb-kind]")).toHaveValue("limine");
  await expect(mb.locator("[data-mb-focus]")).toHaveValue(/Their Exhibit D-1 \(Text messages with the wolf\): Hearsay/);

  const ctx = "({ claimEdit: () => null, fail: e => ({ error: e }) })";
  const out = await page.evaluate(c => AgentTools.get("exhibit_objections").run({ add_list: "D-3 Invoice" }, eval(c)), ctx);
  expect(out.result.added).toBe(1);
  expect(out.result.exhibits.map(e => e.label)).toEqual(["D-1", "D-2", "D-3"]);
  expect(out.result.exhibits[0].ticked).toEqual(["Hearsay"]);
  const set = await page.evaluate(c => AgentTools.get("set_exhibit_objection").run({ exhibit: "D-2", ground: "relevance", reason: "The brick house isn't at issue." }, eval(c)), ctx);
  expect(set.result.ticked).toEqual(["Relevance"]);
  const bad = await page.evaluate(c => AgentTools.get("set_exhibit_objection").run({ exhibit: "D-9", ground: "auth" }, eval(c)), ctx);
  expect(bad.error).toContain("No exhibit");
});
