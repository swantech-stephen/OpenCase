// Presentation mode (issue #220): an exhibit page called up by trial number shows on the audience screen (a second
// window), is zoomed, highlighted and called out from the presenter's preview, shown beside another document, and
// logged as admitted, which fills in the trial exhibit list.
const { test, expect, openApp, fixture } = require("./helpers");

test("call up, zoom, highlight and log a trial exhibit on a second screen", async ({ page, context }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2 && (CaseDocs.exhibits(caseData)[0].pages || []).every(p => p.imageBase64), null, { timeout: 20_000 });
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    TrialExhibits.set(caseData, [ProductionExport.keyOf(CaseDocs.exhibits(caseData)[0])]);
    People.add(caseData, { name: "Dana Smith", role: "Witness" });
    caseData.timeline = [{ date: "2026-01-02", event: "Dana Smith signed the intake form", status: "Denied" }];
  });

  await page.locator("details.menu summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /^Present/ }).click();
  const panel = page.locator(".app-dialog", { hasText: "Exhibit log" });
  const [screen] = await Promise.all([context.waitForEvent("page"), panel.getByRole("button", { name: "Open audience screen" }).click()]);
  await screen.waitForLoadState();
  await expect(panel.locator(".presenter-status")).toHaveText("Screen connected");

  await panel.locator(".presenter-call[data-pane='0']").fill("P-1, page 2");
  await panel.locator(".presenter-call[data-pane='0']").press("Enter");
  await expect(screen.locator(".present-label")).toHaveText("P-1, page 2 Exhibit 1");
  await expect(screen.locator(".present-page img")).toBeVisible();

  // Drag on the preview: zoom, then highlight, then call out
  const drag = async (tool, from, to) => {
    await panel.getByLabel(tool, { exact: true }).check();
    const box = await panel.locator(".presenter-preview .present-page").boundingBox();
    await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 4 });
    await page.mouse.up();
  };
  await drag("Zoom", [0.1, 0.1], [0.6, 0.4]);
  await expect.poll(() => screen.locator(".present-page").evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)).toBeGreaterThan(1.5);
  await drag("Highlight", [0.2, 0.2], [0.4, 0.25]);
  await expect(screen.locator(".present-mark")).toHaveCount(1);
  await drag("Call out", [0.15, 0.15], [0.5, 0.3]);
  await expect(screen.locator(".present-callout")).toBeVisible();
  await panel.getByRole("button", { name: "Clear" }).click();
  await expect(screen.locator(".present-callout, .present-mark")).toHaveCount(0);

  // Side by side with the notes, then back to one
  await panel.locator(".presenter-call[data-pane='1']").fill("Exhibit 2");
  await panel.getByRole("button", { name: "Side by side" }).click();
  await expect(screen.locator(".present-pane")).toHaveCount(2);
  await expect(screen.locator(".present-pane").nth(1).locator(".present-text")).not.toBeEmpty();
  await panel.locator(".presenter-preview .present-pane").first().click();
  await expect(panel.locator(".presenter-current")).toHaveText("On screen: P-1, page 2");

  // The exhibit log fills in the trial exhibit list
  await panel.getByRole("button", { name: "Offered" }).click();
  await panel.getByRole("button", { name: "Admitted" }).click();
  await expect(panel.locator(".presenter-log li")).toHaveCount(2);
  const list = await page.evaluate(() => ({ log: caseData.trialLog.map(l => `${l.label} ${l.status}`), html: TrialExhibits.listHtml(caseData) }));
  expect(list.log).toEqual(["P-1 offered", "P-1 admitted"]);
  const today = await page.evaluate(() => DateInput.localDay(new Date().toISOString()));   // the day here, not the UTC day
  expect(list.html).toContain(today);

  // The witness checklist is kept with the case
  await panel.locator(".presenter-witness").selectOption({ label: "Dana Smith" });
  await panel.locator(".presenter-outline input[type=checkbox]").first().check();
  expect(await page.evaluate(() => Object.values(caseData.witnessChecks)[0].length)).toBe(1);

  await panel.getByRole("button", { name: "One document" }).click();
  await expect(screen.locator(".present-pane")).toHaveCount(1);
  await panel.getByRole("button", { name: "Blank screen" }).click();
  await expect(screen.locator(".present-root")).toHaveClass(/is-blank/);
});
