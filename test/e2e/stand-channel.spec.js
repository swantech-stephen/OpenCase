// The Farm stand channel (#1306): a public channel built from the channel board alone, in a window on this computer
// and at its own link on another screen with no sign-in.
const { test, expect, openApp } = require("./helpers");

test("Farm stand channel: plays the board in a window and on another screen; nothing from the case shows", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(async () => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    caseData.channelBoard.tagline = "Brick-built since 1998";
    ChannelBoard.addPost(caseData, { kind: "special", title: "Two dozen eggs for $9", text: "This week only" });
    ChannelBoard.addPrice(caseData, { item: "Eggs", price: "5", unit: "dozen" });
    ChannelBoard.addPrice(caseData, { item: "Honey", price: "9.50", unit: "jar", soldOut: true });
    const d = new Date().getDay();
    ChannelBoard.setHours(caseData, d, "00:00", "23:59");
    saveCaseState(); renderAll(); await saveCaseToCloud();
    openChannelBoard();
  });
  const dlg = page.locator("dialog[open]").last();
  const genre = dlg.locator('[data-cb-genre="stand"]');

  // in a window on this computer
  const [win] = await Promise.all([page.waitForEvent("popup"), genre.getByRole("button", { name: "Open the Farm stand channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator("#chCase")).toHaveText("Three Pigs Farm");
  for (let i = 0; i < 4 && !(await win.locator(".ch-card h2").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("Three Pigs Farm");
  await expect(win.locator(".ch-status")).toHaveText("Open");
  await expect(win.locator(".ch-card")).toContainText("Open until 11:59 pm");
  await expect(win.locator("#chMark, #chOpen, #chAsk, #chAdd")).toHaveCount(0);
  for (let i = 0; i < 6 && !(await win.locator(".ch-prices").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-prices tr")).toHaveCount(2);
  await expect(win.locator(".ch-prices tr").first()).toContainText("$5.00 / dozen");
  await expect(win.locator(".ch-prices tr.is-out")).toContainText("Sold out");
  await win.keyboard.press(" ");
  if (process.env.STAND_SHOT) await win.waitForTimeout(700), await win.screenshot({ path: process.env.STAND_SHOT });
  // a change on the board reaches the window
  await dlg.getByLabel("Honey is sold out").uncheck();
  await expect(win.locator(".ch-prices tr.is-out")).toHaveCount(0);
  await expect(win.locator(".ch-prices")).toContainText("$9.50 / jar");
  await win.close();

  // on another screen, signed out
  await genre.getByRole("button", { name: "Play on another screen" }).click();
  const url = (await genre.locator(".cb-url").textContent()).trim();
  expect(url).toMatch(/\/tv\/[0-9a-f]{40}$/);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const screen = await ctx.newPage();
  const path = new URL(url).pathname;
  await page.evaluate(() => saveCaseToCloud());
  await screen.goto(`${new URL(page.url()).origin}${path}`);
  await expect(screen.locator("#chCase")).toHaveText("Three Pigs Farm");
  const prog = await screen.evaluate(async t => (await fetch(`/api/tv/${t}`)).json(), path.split("/").pop());
  expect(prog.public).toBe(true);
  expect(prog.segments.map(s => s.id)).toEqual(["welcome", "prices", "specials", "hours"]);
  expect(JSON.stringify(prog)).not.toMatch(/Wolfe|Porcino|Exhibit|wolf/i);
  for (let i = 0; i < 8 && !(await screen.locator(".ch-card", { hasText: "Two dozen eggs" }).count()); i++) await screen.keyboard.press("ArrowRight");
  await expect(screen.locator(".ch-card h2")).toHaveText("Two dozen eggs for $9");
  await expect(screen.locator("#chMark")).toHaveCount(0);
  await expect(screen.locator("#chRec")).toBeHidden();
  if (process.env.STAND_SHOT2) await screen.waitForTimeout(700), await screen.screenshot({ path: process.env.STAND_SHOT2 });

  // off: the screen's link stops
  await genre.getByRole("button", { name: "Turn the link off" }).click();
  await expect(genre.getByRole("button", { name: "Play on another screen" })).toBeVisible();
  expect((await screen.request.get(`/api/tv/${path.split("/").pop()}`)).status()).toBe(404);
  await ctx.close();
});
