// Stand board (#1314): a post with a photo, sold out and a new price from the phone go on the channel board with no
// Accept step, and reach the stand's program.
const { test, expect, openApp } = require("./helpers");

test("Stand board: the phone posts, marks sold out and sets a price; the board takes them", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    ChannelBoard.addPrice(caseData, { item: "Eggs", price: "5", unit: "dozen" });
    saveCaseState();
  });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='stand'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#sbPrices li")).toHaveCount(1);
  await expect(phone.locator("#sbPrices li")).toContainText("$5.00 / dozen");
  await expect(phone.locator(".cp-owner-only", { hasText: "Posts and prices go on your channel board" })).toBeVisible();

  // a post with a photo
  await phone.locator("#sbPost").click();
  await expect(phone.locator("#sbError")).toHaveText("Write a title or a line.");
  await phone.locator("#sbTitle").fill("Strawberries");
  await phone.locator("#sbText").fill("Picked this morning");
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 80; c.height = 60; const x = c.getContext("2d"); x.fillStyle = "#c22"; x.fillRect(0, 0, 80, 60); return c.toDataURL("image/png").split(",")[1]; });
  await phone.locator("#sbShot").setInputFiles({ name: "berries.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(phone.locator("#sbCount")).toHaveText("Photo attached ✓");
  if (process.env.SB_SHOT) await phone.screenshot({ path: process.env.SB_SHOT, fullPage: true });
  await phone.locator("#sbPost").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  // sold out, and a new item
  await phone.locator("#sbPrices button").click();
  await expect(phone.locator("#sbPrices li")).toContainText("Sold out");
  await phone.locator("#sbSetPrice").click();
  await expect(phone.locator("#sbPriceError")).toHaveText("Name the item.");
  await phone.locator("#sbItem").fill("Honey");
  await phone.locator("#sbPrice").fill("9.5");
  await phone.locator("#sbUnit").fill("jar");
  await phone.locator("#sbSetPrice").click();
  await expect(phone.locator("#sbPrices li")).toHaveCount(2);
  await expect(phone.locator("#cpSent li")).toHaveCount(3);

  // the counter screen shows them already, before the computer has taken them (the saved board hasn't changed yet)
  const tv = await page.evaluate(async () => {
    await saveCaseToCloud();
    const link = await (await fetch("/api/channel/public/stand", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
    const prog = await (await fetch(`/api/tv/${link.url.split("/tv/")[1]}`)).json();
    return { segs: prog.segments.map(x => x.id), fresh: prog.segments.find(x => x.id === "fresh").cards[0], prices: prog.segments.find(x => x.id === "prices").cards[0].prices.map(p => [p.item, p.price]), saved: ChannelBoard.read(caseData).posts.length };
  });
  expect(tv.segs).toEqual(["welcome", "fresh", "prices"]);
  expect(tv.fresh.heading).toBe("Strawberries");
  expect(tv.fresh.image).toMatch(/^data:image\/png;base64,/);
  expect(tv.prices).toEqual([["Eggs", "Sold out"], ["Honey", "$9.50 / jar"]]);
  expect(tv.saved).toBe(0);

  // SuperSuit takes them when it next looks, with no Accept step
  await page.evaluate(() => fetchCompanionInbox());
  await expect.poll(() => page.evaluate(() => ChannelBoard.read(caseData).posts.length)).toBe(1);
  const board = await page.evaluate(() => ChannelBoard.read(caseData));
  expect(board.posts[0]).toMatchObject({ kind: "fresh", title: "Strawberries", text: "Picked this morning" });
  expect(board.posts[0].image).toMatch(/^data:image\/jpeg/);
  expect(board.posts[0].until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(board.prices.map(p => [p.item, p.price, p.soldOut])).toEqual([["Eggs", 500, true], ["Honey", 950, false]]);
  await expect.poll(() => page.evaluate(async () => (await (await fetch("/api/companion/inbox")).json()).items.length)).toBe(0);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(0);
  const prog = await page.evaluate(() => PublicChannels.program("stand", caseData));
  expect(prog.segments.map(s => s.id)).toEqual(["welcome", "fresh", "prices"]);
  // the phone gets the board's list back
  await phone.reload();
  await expect(phone.locator("#sbPrices li")).toHaveCount(2);
  await expect(phone.locator("#sbPrices li").nth(1)).toContainText("$9.50 / jar");
  await phoneCtx.close();
});
