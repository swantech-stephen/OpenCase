// Channel board (#1305): posts, a price list and hours for a public screen, kept apart from the rest of the records.
const { test, expect, openApp } = require("./helpers");

test("Channel board: add a post and a price, mark it sold out, set hours", async ({ page }) => {
  // Hours of 00:00 to 23:59 are "open" except in the day's last minute, so the test runs at noon of the same day
  { const d = new Date(); d.setHours(12, 0, 0, 0); await page.clock.setFixedTime(d); }
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openChannelBoard(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".cb-intro").first()).toContainText("Public channels play only what's on this board");
  await dlg.locator("[data-cb-name]").fill("Three Pigs Farm");
  await dlg.locator("[data-cb-name]").blur();

  // a post needs words
  await dlg.locator("[data-cb-addpost]").click();
  await expect(dlg.locator(".notice-error")).toHaveText("Write a title or a line of text.");
  await dlg.locator("[data-cb-kind]").selectOption("special");
  await dlg.locator("[data-cb-title]").fill("Eggs are back Saturday");
  await dlg.locator("[data-cb-text]").fill("Brown and white, by the dozen");
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 40; c.height = 30; const x = c.getContext("2d"); x.fillStyle = "#c96"; x.fillRect(0, 0, 40, 30); return c.toDataURL("image/png").split(",")[1]; });
  await dlg.locator("[data-cb-file]").setInputFiles({ name: "eggs.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(dlg.locator(".cb-pic img")).toBeVisible();
  await expect(dlg.locator("[data-cb-title]")).toHaveValue("Eggs are back Saturday");
  await dlg.locator("[data-cb-addpost]").click();
  await expect(dlg.locator(".cb-posts li")).toHaveCount(1);
  await expect(dlg.locator(".cb-posts li")).toContainText("Special · Playing · Farm stand, Waiting room");
  const post = await page.evaluate(() => caseData.channelBoard.posts[0]);
  expect(post).toMatchObject({ id: "BP1", kind: "special", title: "Eggs are back Saturday", channels: ["stand", "waiting"] });
  expect(post.image).toMatch(/^data:image\/jpeg;base64,/);

  // change it
  await dlg.locator("[data-cb-edit]").click();
  await dlg.locator("[data-cb-title]").fill("Eggs are back");
  await dlg.locator("[data-cb-addpost]").click();
  await expect(dlg.locator(".cb-posts li strong")).toHaveText("Eggs are back");

  // prices
  await dlg.locator("[data-cb-item]").fill("Eggs");
  await dlg.locator("[data-cb-priceval]").fill("5");
  await dlg.locator("[data-cb-unit]").fill("dozen");
  await dlg.locator("[data-cb-addprice]").click();
  await expect(dlg.locator(".cb-prices tbody tr")).toContainText("$5.00 / dozen");
  await dlg.getByLabel("Eggs is sold out").check();
  expect(await page.evaluate(() => ChannelBoard.priceText(caseData.channelBoard.prices[0]))).toBe("Sold out");

  // hours
  const today = await page.evaluate(() => new Date().getDay());
  const row = dlg.locator(`[data-cb-day="${today}"]`);
  await row.locator("[data-cb-open]").fill("00:00");
  await row.locator("[data-cb-close]").fill("23:59");
  await row.locator("[data-cb-close]").blur();
  await expect(dlg.locator(".cb-open")).toHaveText("Open until 11:59 pm");
  if (process.env.BOARD_SHOT) await dlg.screenshot({ path: process.env.BOARD_SHOT });

  // the history keeps the old price and the new one
  await dlg.locator("[data-cb-item]").fill("Eggs");
  await dlg.locator("[data-cb-priceval]").fill("5.50");
  await dlg.locator("[data-cb-unit]").fill("dozen");
  await dlg.locator("[data-cb-addprice]").click();
  await expect(dlg.locator(".cb-history tbody tr", { hasText: "$5.50 / dozen (was $5.00 / dozen)" })).toHaveCount(1);
  await expect(dlg.locator(".cb-history tbody tr", { hasText: "Sold out" })).toHaveCount(1);
  await dlg.locator("[data-cb-histitem]").selectOption("Eggs");
  await expect(dlg.locator(".cb-history tbody tr")).toHaveCount(4);
  const [file] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-cb-histcsv]").click()]);
  expect(file.suggestedFilename()).toBe("channel-board-history.csv");
  if (process.env.HIST_SHOT) await dlg.locator(".cb-history").screenshot({ path: process.env.HIST_SHOT });

  // the agent tool reads the same board and changes a price
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => "", fail: error => ({ error }) };
    const tool = AgentTools.get ? AgentTools.get("channel_board") : AgentTools.list().find(t => t.name === "channel_board");
    await tool.run({ set_price: { item: "Honey", price: "9.50", unit: "jar" } }, ctx);
    return (await tool.run({}, ctx)).result;
  });
  expect(out.name).toBe("Three Pigs Farm");
  expect(out.prices.map(p => p.price)).toEqual(["$5.50 / dozen", "$9.50 / jar"]);
  expect(await page.evaluate(() => ChannelBoard.history(caseData)[0].byLabel)).toBe("By the assistant");
});
