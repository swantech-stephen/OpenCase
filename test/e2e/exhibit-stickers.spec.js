// Exhibit stickers and stamped trial copies (#566): the demo case's trial exhibits download stamped, named by trial
// number; the sticker sheet lays out for print; the agent tool.
const { test, expect, openApp } = require("./helpers");

test("print exhibit stickers and download the demo case's trial exhibits stamped", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.evaluate(() => {
    caseData.caseInfo.caseNumber = "2026-CV-0042";
    TrialExhibits.set(caseData, CaseDocs.exhibits(caseData).slice(0, 2).map(ProductionExport.keyOf));
    saveCaseState();
    openExhibitStickers();
  });
  const dlg = page.locator("dialog[open] .exhibit-stickers");
  await expect(dlg.locator(".es-chip")).toHaveCount(2);
  await expect(dlg.locator(".es-chip").first()).toContainText("PLAINTIFF'S EXHIBIT");
  await expect(dlg.locator(".es-chip").first()).toContainText("Case No. 2026-CV-0042");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // The print layout: stickers placed in inches on a Letter page
  await page.evaluate(() => { window.print = () => { window.__printed = document.getElementById("stickerPrint").innerHTML; }; });
  await dlg.locator("[data-es-sheet]").selectOption("5163");
  await dlg.locator("[data-es-each]").fill("2");
  await dlg.getByRole("button", { name: "Print stickers" }).click();
  const printed = await page.evaluate(() => window.__printed);
  expect(printed.match(/class="es-sticker"/g).length).toBe(4);
  expect(printed).toContain("width:4in;height:2in");

  // The stamped copies, named by trial number, with the sticker text on page 1 and page numbers after
  await dlg.locator("[data-es-pages]").check();
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Download stamped copies" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^trial-exhibits-stamped-2026-CV-0042-\d{4}-\d{2}-\d{2}\.zip$/);
  const bytes = [...require("fs").readFileSync(await file.path())];
  const out = await page.evaluate(bytes => {
    const files = fflate.unzipSync(new Uint8Array(bytes));
    const latin = u => Array.from(u, b => String.fromCharCode(b)).join("");
    return Object.entries(files).map(([name, data]) => ({ name, first: /\(PLAINTIFF'S EXHIBIT (P-\d)   Case No\. 2026-CV-0042   P-\d-0001\) Tj/.exec(latin(data))?.[1] || "" }));
  }, bytes);
  expect(out.map(f => f.name.slice(0, 6))).toEqual(["P-1 - ", "P-2 - "]);
  expect(out.map(f => f.first)).toEqual(["P-1", "P-2"]);
  expect(out.every(f => / \(stamped\)\.pdf$/.test(f.name))).toBe(true);

  const listed = await page.evaluate(() => AgentTools.get("exhibit_stickers").run({ each: 2 }, {}));
  expect(listed.result.stickers).toBe(4);
  expect(listed.result.firstPageStamp).toBe("PLAINTIFF'S EXHIBIT P-1   Case No. 2026-CV-0042");
});
