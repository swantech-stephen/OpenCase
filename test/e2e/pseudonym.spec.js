// Keep my name private (#712): factors, the true name in drafts replaced, the drafted motion and sealed notice, and
// the pseudonym_motion tool.
const { test, expect, openApp } = require("./helpers");

test("pseudonym: factors, replace in drafts, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.pseudonym; caseData.drafts = caseData.drafts || []; caseData.drafts.push({ id: "psd1", type: "letter", title: "Letter to clinic", html: "<p>Patient Rowan Quill asks for records.</p>" }); });

  page.evaluate(() => { openPseudonym(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Keep my name private" });
  await dialog.locator('[data-ps="trueName"]').fill("Rowan Quill");
  await dialog.locator('[data-ps="trueName"]').dispatchEvent("change");
  await dialog.locator('[data-ps-matter="medical"]').check();
  await dialog.locator('[data-ps="theyKnow"]').selectOption("yes");
  await expect(dialog.locator(".ps-factors .ps-for")).toHaveCount(2);
  await expect(dialog.locator(".ps-mentions", { hasText: "Letter to clinic (1)" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator("[data-ps-replace]").click();
  await expect(dialog.locator(".ps-mentions")).toHaveCount(0);
  expect(await page.evaluate(() => caseData.drafts.find(d => d.id === "psd1").html)).toBe("<p>Patient Jane Doe asks for records.</p>");
  await dialog.getByRole("button", { name: "Draft the motion and sealed notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Sealed notice of true name"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Sealed notice of true name").html)).toContain("true name is Rowan Quill");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("pseudonym_motion").run({ matters: ["medical", "retaliation"], harm: "Threats from coworkers." }, ctx);
    return { known: r.result.trueNameSet, leaked: JSON.stringify(r.result).includes("Rowan Quill"), harm: r.result.factors.find(f => f.id === "harm").result };
  });
  expect(out).toEqual({ known: true, leaked: false, harm: "for" });
});
