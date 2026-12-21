// The case channel on a TV (#1253): make the link in the Case channel window, open it in another browser with no
// sign-in, it plays the saved case in private room with no Add to the case, and turning it off ends it.
const { test, expect, openApp } = require("./helpers");

test("Case channel on a TV: a link another screen opens with no sign-in", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(async () => {
    localStorage.removeItem("case-channel-prefs");
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    caseData.testify = [{ id: "N1", text: "Gate left open by the barn", createdAt: "2026-04-30T10:00:00.000Z", files: [] }];
    saveCaseState(); renderAll(); await saveCaseToCloud();
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const tv = dlg.locator(".cc-tv");
  await tv.getByRole("button", { name: "Play on a TV" }).click();
  const url = (await tv.locator(".ctv-url").textContent()).trim();
  expect(url).toMatch(/\/tv\/[0-9a-f]{40}$/);
  await expect(tv.locator(".phone-qr-code svg").first()).toBeVisible();
  await expect(tv.locator(".ctv-private")).toContainText("Private room is on");
  if (process.env.SHOT) await tv.screenshot({ path: process.env.SHOT });

  // Another browser, signed out: the TV
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const screen = await ctx.newPage();
  const path = new URL(url).pathname;
  await screen.goto(`${new URL(page.url()).origin}${path}`);
  await expect(screen.locator(".ch-title-card h1")).toBeVisible();
  expect(await screen.evaluate(() => channelTv())).toMatch(/^[0-9a-f]{40}$/);
  await expect(screen.locator("#chCase")).toHaveText("This case");
  // Skip to the notes: they play, with no Add to the case
  await expect.poll(async () => {
    await screen.keyboard.press("ArrowRight");
    return screen.evaluate(() => channelState().seg);
  }, { timeout: 15000, intervals: [50] }).toBe("notes");
  await screen.keyboard.press("ArrowRight");
  await expect(screen.locator(".ch-card")).toContainText("Gate left open by the barn");
  await expect(screen.locator("#chAdd")).toHaveCount(0);
  expect(await screen.locator("body").innerText()).not.toMatch(/Wolfe|Porcino/);
  if (process.env.SHOT2) await screen.waitForTimeout(900), await screen.screenshot({ path: process.env.SHOT2 });

  // A phone as the remote (#1263): Pause and Next move the TV, and the remote shows what's on screen
  await expect(tv.locator(".ctv-remote-url")).toHaveText(`${url}/remote`);
  const phone = await ctx.newPage();
  await phone.setViewportSize({ width: 390, height: 760 });
  await phone.goto(`${new URL(page.url()).origin}${path}/remote`);
  await expect(phone.locator("#chrHeading")).toHaveText(await screen.locator(".ch-card h2").textContent(), { timeout: 10000 });
  await expect(phone.locator("#chrSource")).toContainText("Source:");
  const before = await screen.evaluate(() => channelState().at);
  await phone.locator("[data-cmd=toggle]").click();
  await expect.poll(() => screen.evaluate(() => channelState().paused), { timeout: 8000 }).toBe(true);
  await expect(phone.locator("#chrPlay")).toHaveText("Play", { timeout: 8000 });
  await phone.locator("[data-cmd=next]").click();
  await expect.poll(() => screen.evaluate(() => channelState().at), { timeout: 8000 }).not.toBe(before);
  if (process.env.SHOT3) await phone.waitForTimeout(1500), await phone.screenshot({ path: process.env.SHOT3 });
  await phone.close();

  // Private room in the workspace window doesn't change the TV's; the TV's own box does
  await dlg.locator("[data-opt=privacy]").check();
  await dlg.locator("[data-opt=privacy]").uncheck();
  await expect(tv.locator(".ctv-private")).toContainText("Private room is on");
  await tv.locator("[data-ctv-opt=privacy]").uncheck();
  await expect(tv.locator(".ctv-private")).toContainText("Private room is off");
  const prog = await screen.evaluate(async t => (await fetch(`/api/tv/${t}`)).json(), path.split("/").pop());
  expect(JSON.stringify(prog)).toMatch(/Wolfe/);

  // Off: the TV says so
  page.once("dialog", d => d.accept());
  await tv.getByRole("button", { name: "Turn the link off" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Turn off" }).click();
  await expect(tv.getByRole("button", { name: "Play on a TV" })).toBeVisible();
  expect((await screen.request.get(path)).status()).toBe(404);
  await ctx.close();
});
