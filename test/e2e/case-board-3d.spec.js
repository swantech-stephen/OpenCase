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
  await expect(board.locator(".board-progress")).toHaveCount(0);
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

  // Facts sit in front of claims: the front card scales up, the back one down
  const scale = sel => board.locator(sel).first().evaluate(el => Number(/scale\(([\d.]+)\)/.exec(el.style.transform)[1]));
  await page.evaluate(() => caseBoard3DView("front"));
  expect(await scale(".board-card.type-event")).toBeGreaterThan(await scale(".board-card.type-count"));

  // By date: the latest fact is in front of the earliest
  await board.getByLabel("What sets each card's depth").selectOption("date");
  const early = await scale('.board-card.type-event:has-text("signed the lease")');
  const late = await scale('.board-card.type-event:has-text("stopped paying")');
  expect(late).toBeGreaterThan(early);

  // Shift+drag turns the board, inverted: right turns it left, down tips it back
  const angle = () => page.evaluate(() => [caseBoard3DSettings().rotY, caseBoard3DSettings().rotX, CaseBoard.boardOf(caseData).view.x]);
  const [y0, x0, pan0] = await angle();
  const vp = await board.locator(".board-viewport").boundingBox();
  // A spot on the background with no card on it
  const spot = await page.evaluate(({ x, y, width: w, height: h }) => {
    for (let py = y + 10; py < y + h - 10; py += 20) for (let px = x + 10; px < x + w - 10; px += 20) {
      const el = document.elementFromPoint(px, py);
      if (el && el.closest(".board-viewport") && !el.closest(".board-card, .board-link-label")) return { x: px, y: py };
    }
    return null;
  }, vp);
  await page.keyboard.down("Shift");
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x + 200, spot.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  const [y1, x1, pan1] = await angle();
  expect(y0 - y1).toBeGreaterThan(40);
  expect(x1 - x0).toBeGreaterThan(10);
  expect(pan1).toBe(pan0);
  // A plain drag on the background pans, without turning
  const spot2 = await page.evaluate(({ x, y, width: w, height: h }) => {
    for (let py = y + 10; py < y + h - 10; py += 20) for (let px = x + 10; px < x + w - 10; px += 20) {
      const el = document.elementFromPoint(px, py);
      if (el && el.closest(".board-viewport") && !el.closest(".board-card, .board-link-label")) return { x: px, y: py };
    }
    return null;
  }, vp);
  await page.mouse.move(spot2.x, spot2.y);
  await page.mouse.down();
  await page.mouse.move(spot2.x + 100, spot2.y, { steps: 4 });
  await page.mouse.up();
  const [y2, , pan2] = await angle();
  expect(y2).toBe(y1);
  expect(pan2 - pan1).toBeGreaterThan(50);
  // Dragging a card moves its 3D place only
  const flatBefore = await page.evaluate(() => CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y]));
  const claim = await board.locator(".board-card.type-count .board-card-title").first().boundingBox();
  await page.mouse.move(claim.x + 10, claim.y + 5);
  await page.mouse.down();
  await page.mouse.move(claim.x + 90, claim.y + 45, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => Object.keys(caseBoard3DSettings().pos).length)).toBe(1);
  expect(await page.evaluate(() => CaseBoard.boardOf(caseData).cards.map(c => [c.x, c.y]))).toEqual(flatBefore);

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
  // The saved case loads after the page does: wait for it, not just for the app
  await page.waitForFunction(() => window.caseData && window.renderAll && (caseData.timeline || []).length === 3);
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
