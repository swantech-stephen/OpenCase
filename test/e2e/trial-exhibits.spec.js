// Trial exhibits (#129): picked (cited ones by default), numbered P-1 …, listed in a draft and zipped by trial number
const { execFileSync } = require("child_process");
const { test, expect, openApp, fixture } = require("./helpers");

test("pick trial exhibits, make the exhibit list and download them named by trial number", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline.push({ servedBy: "PLAINTIFF", date: "Apr 6, 2026", event: "The accident notes were written #[Exhibit 2].", status: "Pending" });
    renderAll();
  });

  // First time: the cited exhibit is ticked. Add Exhibit 1 too; the first list is numbered in exhibit order
  await page.evaluate(() => { openTrialExhibits(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Trial exhibits" });
  await expect(dialog.locator('input[data-trial="1"]')).toBeChecked();
  await expect(dialog.locator('input[data-trial="0"]')).not.toBeChecked();
  await dialog.locator('input[data-trial="0"]').check();
  await dialog.getByRole("button", { name: "Save" }).click();
  expect(await page.evaluate(() => TrialExhibits.list(caseData).map(t => `${t.label}=${t.ex.id}`))).toEqual(["P-1=Exhibit 1", "P-2=Exhibit 2"]);

  // Numbers stay put: drop Exhibit 1 and add it back, and it comes after Exhibit 2
  await page.evaluate(() => { openTrialExhibits(); });
  await dialog.locator('input[data-trial="0"]').uncheck();
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.evaluate(() => { openTrialExhibits(); });
  await dialog.locator('input[data-trial="0"]').check();
  await dialog.getByRole("button", { name: "Make exhibit list" }).click();
  expect(await page.evaluate(() => TrialExhibits.list(caseData).map(t => `${t.label}=${t.ex.id}`))).toEqual(["P-1=Exhibit 2", "P-2=Exhibit 1"]);
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Trial Exhibit List");
  expect(draft.html).toContain("TRIAL EXHIBIT LIST");
  expect(draft.html).toMatch(/>P-1<\/td>.*?Exhibit 2.*?>P-2<\/td>.*?Exhibit 1/s);
  await page.keyboard.press("Escape");
  await expect(page.locator('.exhibit-card[data-ref-index="1"] .trial-badge')).toHaveText("Trial P-1");

  // The binder labels them too
  await page.evaluate(() => exportPrintableBinder());
  const binder = page.frameLocator("#binderFrame");
  await expect(binder.locator(".exhibit-header h2").nth(1)).toContainText("Exhibit 2 Trial Exhibit P-1");
  await expect(binder.locator(".flip-page-number").first()).toContainText("P-2");
  await page.keyboard.press("Escape");

  // The zip: originals named by trial number
  await page.evaluate(() => { openTrialExhibits(); });
  await expect(dialog.locator(".trial-exhibit-label").first()).toHaveText("P-2");
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download zip" }).click()]);
  const zip = info.outputPath("trial.zip");
  await download.saveAs(zip);
  expect(execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort()).toEqual([
    "P-1 - PLTF-000003 Exhibit 2 - notes.txt",
    "P-2 - PLTF-000001-000002 Exhibit 1 - medical.pdf"
  ]);
});
