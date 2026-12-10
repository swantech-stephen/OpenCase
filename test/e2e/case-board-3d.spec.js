// Case board in 3D: depth by kind/date/connections, turning by dragging, best angle and spread, saved with the case
const { test, expect, openApp, collectErrors } = require("./helpers");

test("turn the case board in 3D to untangle crossing lines", async ({ page }) => {
  const errors = [];
  collectErrors(page, errors);
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.counts = [{ id: "c1", title: "Breach of contract", description: "They failed to pay rent.", answer: "", servedBy: "PLAINTIFF" }];
    caseData.timeline = [
      { date: "2026-01-02", event: "The parties signed the lease.", status: "Admitted", servedBy: "PLAINTIFF" },
      { date: "2026-03-01", event: "Defendant stopped paying rent.", status: "Denied", servedBy: "PLAINTIFF" },
      { date: "2026-02-01", event: "Landlord sent a notice.", status: "", servedBy: "PLAINTIFF" }
    ];
    renderAll();
    openCaseBoard();
  });
  const board = page.locator("#caseBoard");
  await board.getByRole("button", { name: "Add every claim with its usual elements" }).click();
  await board.getByRole("button", { name: "Add to board" }).click();
  await board.locator(".board-palette-group", { hasText: "Facts" }).getByRole("button", { name: "Add all" }).click();
  await expect(board.locator(".board-stage.is-arranging")).toHaveCount(0);
  // Connect each fact to an element so lines cross the board
  await page.evaluate(() => {
    const b = CaseBoard.boardOf(caseData);
    const facts = b.cards.filter(c => c.type === "event"), els = b.cards.filter(c => c.type === "element");
    facts.forEach((f, i) => CaseBoard.connect(caseData, f.id, els[(i * 2 + 1) % els.length].id, "proves"));
    CaseBoard.connect(caseData, facts[0].id, els[els.length - 1].id, "supports");
    caseBoardChanged();
  });
  const linkCount = await board.locator("path.board-link").count();
  expect(linkCount).toBeGreaterThan(3);

  await board.getByRole("button", { name: "3D", exact: true }).click();
  await expect(board).toHaveClass(/is-3d/);
  await expect(board.getByRole("button", { name: "3D", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(board.locator(".board-minimap")).toHaveCount(0);
  await expect(board.locator("path.board-link")).toHaveCount(linkCount);
  const transformOf = sel => board.locator(sel).first().evaluate(el => el.style.transform);
  expect(await transformOf(".board-card.type-count")).toMatch(/scale/);
  await expect(board.locator(".board-3d-crossings")).toHaveText(/line/);

  // Claims sit in front of exhibits... and facts behind elements: the front card scales up, the back one down
  const scale = sel => board.locator(sel).first().evaluate(el => Number(/scale\(([\d.]+)\)/.exec(el.style.transform)[1]));
  await page.evaluate(() => caseBoard3DView("front"));
  expect(await scale(".board-card.type-count")).toBeGreaterThan(await scale(".board-card.type-event"));

  // By date: the earliest fact is in front of the latest
  await board.getByLabel("What sets each card's depth").selectOption("date");
  const early = await scale('.board-card.type-event:has-text("signed the lease")');
  const late = await scale('.board-card.type-event:has-text("stopped paying")');
  expect(early).toBeGreaterThan(late);

  // Dragging the background turns the board
  const before = await page.evaluate(() => caseBoard3DSettings().rotY);
  const vp = await board.locator(".board-viewport").boundingBox();
  await page.mouse.move(vp.x + 20, vp.y + vp.height - 20);
  await page.mouse.down();
  await page.mouse.move(vp.x + 220, vp.y + vp.height - 20, { steps: 6 });
  await page.mouse.up();
  const after = await page.evaluate(() => caseBoard3DSettings().rotY);
  expect(after - before).toBeGreaterThan(40);

  // Best angle never leaves more crossings than the current one; spreading keeps the flat board's positions
  const flat = await page.evaluate(() => CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y]));
  const crossed = await page.evaluate(() => CaseBoard3D.crossings(document.getElementById("caseBoard").caseBoard3D, CaseBoard.boardOf(caseData).links));
  const best = await page.evaluate(() => caseBoard3DBestAngle());
  expect(best.crossings).toBeLessThanOrEqual(crossed);
  await board.getByRole("button", { name: "Spread in 3D" }).click();
  await expect(page.locator(".toast, .notification, [role=status]").filter({ hasText: "Spread out in 3D" }).first()).toBeVisible();
  expect(await page.evaluate(() => CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y]))).toEqual(flat);
  expect(Object.keys(await page.evaluate(() => caseBoard3DSettings().pos)).length).toBeGreaterThan(0);

  // Saved with the case
  await page.evaluate(() => writeCaseToBrowser());
  await page.reload();
  await page.waitForFunction(() => window.caseData && window.renderAll);
  await page.evaluate(() => openCaseBoard());
  await expect(board).toHaveClass(/is-3d/);
  await expect(board.getByLabel("What sets each card's depth")).toHaveValue("date");

  // Off again: the flat board, cards untransformed
  await board.getByRole("button", { name: "3D", exact: true }).click();
  await expect(board).not.toHaveClass(/is-3d/);
  expect(await transformOf(".board-card.type-count")).toBe("");
  await expect(board.locator(".board-minimap")).toHaveCount(1);
  expect(errors).toEqual([]);
});
