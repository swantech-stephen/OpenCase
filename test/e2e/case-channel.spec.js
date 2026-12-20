// Case channel (#1250): the channel window plays the case's own records card by card, skips with the arrow keys,
// follows the choices made in the workspace, and hides names in private room.
const { test, expect, openApp } = require("./helpers");

test("Case channel: plays the case in its own window, follows the choices, private room hides names", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem("case-channel-prefs"); caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".cc-preview li").first()).toBeVisible();
  const lineup = await dlg.locator(".cc-preview li").count();
  expect(lineup).toBeGreaterThanOrEqual(4);
  if (process.env.CC_SHOT) await dlg.screenshot({ path: process.env.CC_SHOT });

  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(dlg.locator(".cc-status")).toHaveText("Channel window connected");
  await expect(win.locator(".ch-title-card h1")).toBeVisible();
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  // skip through: title card, then cards with a source line
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toBeVisible();
  const state = await win.evaluate(() => channelState());
  expect(state.card).toBe(0);
  if (process.env.CC_SHOT2) await win.waitForTimeout(900), await win.screenshot({ path: process.env.CC_SHOT2 });
  // pause holds the card
  await win.keyboard.press(" ");
  expect((await win.evaluate(() => channelState())).paused).toBe(true);

  // only the claims, in private room: the window follows
  await dlg.locator("[data-seg]").evaluateAll(els => els.forEach(e => { e.checked = e.dataset.seg === "claims"; }));
  await dlg.locator("[data-opt=privacy]").check();
  await expect(win.locator("#chCase")).toHaveText("This case");
  await expect.poll(() => win.evaluate(() => channelState().seg)).toBe("claims");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toContainText("Count 1");
  const text = await win.locator("body").innerText();
  expect(text).not.toMatch(/Wolfe|Porcino/);
  if (process.env.CC_SHOT3) await win.screenshot({ path: process.env.CC_SHOT3 });
  await win.close();
});

test("Case channel: the agent tool lists today's lineup", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem("case-channel-prefs"); caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); });
  const out = await page.evaluate(() => AgentTools.get("case_channel").run({}, {}));
  expect(out.result.segments.length).toBeGreaterThanOrEqual(4);
  expect(out.step).toMatch(/Case channel: \d+ segments today/);
});

test("Case channel: a note rolling on the channel goes into the case with one press", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["notes", "farm"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.testify = [{ id: "N1", text: "Saw the wolf at the fence again #wolf", createdAt: "2026-04-30T10:00:00.000Z", files: [] }];
    caseData.farm = { fields: [{ id: "F1", name: "North 40" }], fieldLog: [{ id: "L1", fieldId: "F1", date: "2026-04-20", what: "planted", crop: "corn" }], animals: [], treatments: [] };
    normalizeCaseData(); saveCaseState(); renderAll(); openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const before = await page.evaluate(() => caseData.timeline.length);
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-title-card h1")).toBeVisible();
  // find the note card
  for (let i = 0; i < 6 && !(await win.locator(".ch-card", { hasText: "Saw the wolf" }).count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card")).toContainText("Saw the wolf at the fence again");
  await win.keyboard.press("a");
  await expect(win.locator(".ch-toast")).toHaveText("Note N1 added to the chronology as Pending.");
  await expect(win.locator(".ch-in")).toHaveText("In the case ✓");
  await expect.poll(() => page.evaluate(() => caseData.timeline.length)).toBe(before + 1);
  expect(await page.evaluate(() => caseData.timeline.at(-1))).toMatchObject({ status: "Pending", testify: "N1" });
  // the farm log card: a fact citing the log
  for (let i = 0; i < 6 && !(await win.locator(".ch-card", { hasText: "North 40" }).count()); i++) await win.keyboard.press("ArrowRight");
  await win.locator("#chAdd").click();
  await expect(win.locator(".ch-toast")).toHaveText("Added to the chronology as Pending.");
  expect(await page.evaluate(() => caseData.timeline.at(-1))).toMatchObject({ channelRef: "farm:L1", event: "Farm log: planted, corn on North 40" });
  if (process.env.CC_SHOT4) await win.waitForTimeout(900), await win.screenshot({ path: process.env.CC_SHOT4 });
  await win.close();
});
