// E-file (issue #282): the court's sites are listed and the address is saved; attaching a file-stamped copy reads
// the stamp, keeps the copy as an original and records the filing; the draft shows "Filed"; the agent tool lists it
const { test, expect, openApp } = require("./helpers");
const { PDFDocument, StandardFonts } = require("pdf-lib");

test("e-file: the stamp on the filed copy is read, checked and saved with the case", async ({ page }, info) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pg = doc.addPage([612, 792]);
  pg.drawText("EFILED IN OFFICE CLERK OF SUPERIOR COURT COBB COUNTY, GEORGIA", { x: 40, y: 760, size: 8, font });
  pg.drawText("24-1-0123-45 MAR 14, 2025 10:22 AM Connie Taylor, Clerk", { x: 40, y: 748, size: 8, font });
  pg.drawText("Envelope: 18234567", { x: 40, y: 736, size: 8, font });
  pg.drawText("PLAINTIFF'S MOTION TO COMPEL", { x: 200, y: 600, size: 14, font });
  const file = info.outputPath("stamped.pdf");
  require("fs").writeFileSync(file, await doc.save());

  await openApp(page);
  await page.evaluate(() => {
    caseData.jurisdiction = "GA";
    caseData.caseInfo = { ...(caseData.caseInfo || {}), caseNumber: "" };
    caseData.drafts = [{ id: "d1", type: "motion", title: "Motion to Compel", html: "<p>x</p>", updatedAt: new Date().toISOString() }];
    saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openEfiling("d1"); });
  const dlg = page.locator(".app-dialog", { hasText: "E-file: Motion to Compel" });
  await expect(dlg.locator(".ef-portals a", { hasText: "PeachCourt" })).toHaveAttribute("href", /peachcourt/);
  await dlg.locator("[data-ef-portal]").fill("https://efile.example.test/");
  await dlg.locator("[data-ef-portal]").dispatchEvent("change");
  expect(await page.evaluate(() => caseData.efiling.portalUrl)).toBe("https://efile.example.test/");

  await dlg.locator("[data-ef-file]").setInputFiles(file);
  await expect(dlg.locator("[data-ef-found]")).toContainText("Read the stamp");
  await expect(dlg.locator("[data-ef-date]")).toHaveValue("2025-03-14");
  await expect(dlg.locator("[data-ef-env]")).toHaveValue("18234567");
  await expect(dlg.locator("[data-ef-case]")).toHaveValue("24-1-0123-45");
  if (process.env.EF_SHOT) await dlg.screenshot({ path: process.env.EF_SHOT });
  await dlg.locator("[data-ef-save]").click();
  await expect(dlg.locator("[data-ef-status]")).toContainText("filed 2025-03-14");
  await expect(dlg.locator(".ef-filings li")).toContainText("envelope 18234567");

  const saved = await page.evaluate(() => ({ f: caseData.filings[0], d: caseData.drafts[0].filed, no: caseData.caseInfo.caseNumber }));
  expect(saved.f.original.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(saved.f.portal).toBe("https://efile.example.test/");
  expect(saved.d.at).toBe("2025-03-14");
  expect(saved.no).toBe("24-1-0123-45");
  await expect(page.locator("#draftsList .draft-filed")).toHaveText("Filed 2025-03-14");

  const out = await page.evaluate(() => AgentTools.get("get_filings").run({}, { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.filings[0].envelope).toBe("18234567");
  expect(out.result.portals[0].url).toBe("https://efile.example.test/");
});
