// Arranging a big case board runs in the background with a progress bar (cancel included), and the page stays responsive
const { test, expect, openApp } = require("./helpers");

async function bigBoard(page) {
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.counts = ["Breach of contract", "Negligence", "Fraud", "Conversion"].map((title, i) => ({ id: "c" + i, title, description: "", answer: "", servedBy: "PLAINTIFF" }));
    caseData.timeline = Array.from({ length: 120 }, (_, i) => ({ date: `2025-${String(1 + i % 12).padStart(2, "0")}-${String(1 + i % 27).padStart(2, "0")}`, event: `Fact number ${i} happened.`, status: i % 3 ? "Denied" : "Admitted", servedBy: "PLAINTIFF" }));
    renderAll(); openCaseBoard();
    caseBoardStart(); caseBoardCancelJob();
    const b = CaseBoard.boardOf(caseData);
    CaseBoard.catalog(caseData).filter(it => it.type === "event").forEach(it => CaseBoard.addCard(caseData, "event", it.key));
    const els = b.cards.filter(c => c.type === "element"), f = b.cards.filter(c => c.type === "event");
    f.forEach((x, i) => { CaseBoard.connect(caseData, x.id, els[(i * 7) % els.length].id, "proves"); CaseBoard.connect(caseData, x.id, els[(i * 11 + 3) % els.length].id, "supports"); });
    renderCaseBoard();
  });
}

test("arranging a big board shows progress, can be cancelled, and never freezes the page", async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  await bigBoard(page);
  const board = page.locator("#caseBoard");
  const toolbar = board.getByRole("button", { name: "3D" });

  // Cancel: the bar goes away and the cards stay where they were
  const before = await page.evaluate(() => JSON.stringify(CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y])));
  await page.evaluate(() => { window.__job = caseBoardArrange("best", { quiet: true }); });
  const bar = board.locator(".board-progress");
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuenow", /\d+/);
  await expect(toolbar).toBeVisible();                       // the bar doesn't cover the toolbar
  await bar.getByRole("button", { name: "Cancel" }).click();
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y])))).toBe(before);

  // Run it through: frames keep coming while it works, and the new positions land at the end
  const r = await page.evaluate(async () => {
    let last = performance.now(), worst = 0, on = true, sawBar = false;
    const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; sawBar = sawBar || !!document.querySelector(".board-progress"); if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await caseBoardArrange("spread", { quiet: true });
    on = false;
    return { worst, sawBar, after: JSON.stringify(CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y])) };
  });
  expect(r.sawBar).toBe(true);
  expect(r.worst).toBeLessThan(500);
  expect(r.after).not.toBe(before);
  await expect(bar).toHaveCount(0);
});
