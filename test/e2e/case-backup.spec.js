// More → Download full backup, then restore it (issue #177): the case and every original file make the round trip
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { test, expect, openApp, fixture } = require("./helpers");

test("a full backup holds the case and the original files, and restoring it re-links them", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2 && CaseDocs.exhibits(caseData).every(e => e.pages[0]?.original?.id), null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  const oldIds = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => e.pages[0].original.id));

  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportCaseBackup())]);
  expect(download.suggestedFilename()).toMatch(/-backup-\d{4}-\d\d-\d\d\.opencase\.zip$/);
  const zip = info.outputPath("backup.opencase.zip");
  await download.saveAs(zip);
  const listing = execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort();
  expect(listing).toEqual(["case.json", "manifest.json", `originals/${oldIds[0]}/medical.pdf`, `originals/${oldIds[1]}/notes.txt`].sort());
  const manifest = JSON.parse(execFileSync("unzip", ["-p", zip, "manifest.json"]).toString());
  expect(manifest.format).toBe("opencase-backup");
  expect(manifest.originals.every(o => /^[0-9a-f]{64}$/.test(o.sha256))).toBe(true);
  expect(execFileSync("unzip", ["-p", zip, `originals/${oldIds[0]}/medical.pdf`]).equals(fs.readFileSync(fixture("medical.pdf")))).toBe(true);

  // Restore into an empty case through the import button
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#importJsonInput", zip);
  await page.locator(".app-dialog button", { hasText: "Restore" }).click();
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  const restored = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => e.pages[0].original.id));
  expect(restored.length).toBe(2);
  expect(restored).not.toEqual(oldIds); // uploaded again as new originals on this server
  const bytes = await page.evaluate(async id => {
    const res = await fetch(`${ORIGINALS_URL}/${id}`);
    return Array.from(new Uint8Array(await res.arrayBuffer()));
  }, restored[1]);
  expect(Buffer.from(bytes).equals(fs.readFileSync(fixture("notes.txt")))).toBe(true);
  await expect(page.locator(".toast, .notify, [role=status]").filter({ hasText: /Loaded "backup\.opencase\.zip"/ }).first()).toBeVisible();
});
