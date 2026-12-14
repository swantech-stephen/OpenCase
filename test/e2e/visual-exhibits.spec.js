// Visual exhibits (issue #276): pick chronology events and a comparison, preview the slides, download a PDF (one
// page per slide) and a video; the agent tool makes the same file
const { test, expect, openApp } = require("./helpers");

test("visual exhibits: chosen events and a comparison become slides, saved as a PDF and a video; the agent tool does the same", async ({ page }) => {
  test.setTimeout(90000);
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.jack.data));
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openVisualExhibits(); });
  const dlg = page.locator(".app-dialog", { hasText: "Visual exhibits" });
  await dlg.locator("[data-ve-facts] input").nth(0).check();
  await dlg.locator("[data-ve-facts] input").nth(1).check();
  await dlg.locator("[data-ve-add-pair]").click();
  await expect(dlg.locator("[data-ve-count]")).toHaveText("1 / 4");
  await dlg.locator("[data-ve-next]").click();
  await expect(dlg.locator("[data-ve-count]")).toHaveText("2 / 4");
  if (process.env.VE_SHOT) { await page.waitForTimeout(900); await dlg.screenshot({ path: process.env.VE_SHOT }); }

  const pdfDl = page.waitForEvent("download");
  await dlg.locator("[data-ve-pdf]").click();
  const pdf = await pdfDl;
  expect(pdf.suggestedFilename()).toMatch(/demonstrative\.pdf$/);
  const bytes = require("fs").readFileSync(await pdf.path()).toString("latin1");
  expect(bytes.startsWith("%PDF-1.4")).toBe(true);
  expect(bytes).toContain("/Count 4");
  await expect(dlg.locator("[data-ve-status]")).toContainText("4 slides");

  const vidDl = page.waitForEvent("download", { timeout: 30000 });
  await dlg.locator("[data-ve-video]").click();
  await expect(dlg.locator("[data-ve-status]")).toContainText("Recording the video");
  const vid = await vidDl;
  expect(vid.suggestedFilename()).toMatch(/demonstrative\.webm$/);
  expect(require("fs").statSync(await vid.path()).size).toBeGreaterThan(1000);

  const agentDl = page.waitForEvent("download");
  const out = await page.evaluate(() => AgentTools.get("make_visual_exhibit").run({ events: [1, 2], format: "pdf" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  await agentDl;
  expect(out.step.text).toContain("3 slides");
  const bad = await page.evaluate(() => AgentTools.get("make_visual_exhibit").run({ comparisons: [["Exhibit 99", "Exhibit 1"]], format: "pdf" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(bad.error).toContain("Exhibit 99");
});
