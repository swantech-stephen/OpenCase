// The Farm stand channel (#1306): a public channel built from the channel board alone, in a window on this computer
// and at its own link on another screen with no sign-in.
const { test, expect, openApp } = require("./helpers");

test("Farm stand channel: plays the board in a window and on another screen; nothing from the case shows", async ({ page, browser }) => {
  // Hours of 00:00 to 23:59 are "open" except in the day's last minute, so the test runs at noon of the same day
  { const d = new Date(); d.setHours(12, 0, 0, 0); await page.clock.setFixedTime(d); }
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

test("Channel board: the AI's picks go on the screen as backgrounds; with the switch off they wait for Use (#1309)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    const shot = color => { const c = document.createElement("canvas"); c.width = 320; c.height = 200; const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 320, 200); return c.toDataURL("image/jpeg", 0.8); };
    CaseDocs.add(caseData, { uid: "ph1", userDescription: "The lower pasture at dawn", pages: [{ sourceFile: "IMG_2001.jpg", imageBase64: shot("#4a7") }] });
    CaseDocs.add(caseData, { uid: "ph2", pages: [{ sourceFile: "receipt scan.jpg", imageBase64: shot("#eee") }] });
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    caseData.farm = { fields: [], fieldLog: [{ id: "FL1", date: day, what: "Harvested", crop: "strawberries" }] };
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    saveCaseState(); renderAll(); openChannelBoard();
  });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("[data-cb-auto]")).toBeChecked();

  // switch off: the picks wait
  await dlg.locator("[data-cb-auto]").uncheck();
  await dlg.locator("[data-cb-fill]").click();
  await expect(dlg.locator(".cb-fillnote")).toContainText("are waiting below");
  await expect(dlg.locator(".cb-suggestions li")).toHaveCount(2);
  await expect(dlg.locator(".cb-suggestions")).toContainText("Strawberries");
  await expect(dlg.locator(".cb-suggestions")).toContainText("The lower pasture at dawn");
  await expect(dlg.locator(".cb-suggestions")).not.toContainText("receipt");
  expect(await page.evaluate(() => PublicChannels.program("stand", caseData).segments.map(s => s.id))).toEqual(["welcome"]);
  if (process.env.FILL_SHOT) await dlg.locator(".cb-ai").screenshot({ path: process.env.FILL_SHOT });
  await dlg.locator(".cb-suggestions li", { hasText: "The lower pasture" }).locator("[data-cb-use]").click();
  await dlg.locator(".cb-suggestions li", { hasText: "Strawberries" }).locator("[data-cb-dismiss]").click();
  await expect(dlg.locator(".cb-suggestions li")).toHaveCount(0);
  await expect(dlg.locator(".cb-posts li")).toContainText("picked by the AI");
  // looked at once: a second look finds nothing new
  await dlg.locator("[data-cb-fill]").click();
  await expect(dlg.locator(".cb-fillnote")).toContainText("Nothing new to look at");

  // the photo sits behind the stand's cards, and plays as an About us card
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the Farm stand channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 4 && !(await win.locator(".ch-card h2").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("Three Pigs Farm");
  await expect(win.locator("body")).toHaveClass(/has-backdrop/);
  expect(await win.evaluate(() => getComputedStyle(document.getElementById("chStage"), "::before").backgroundImage)).toMatch(/^url\("data:image\/jpeg/);
  if (process.env.FILL_SHOT2) await win.waitForTimeout(700), await win.screenshot({ path: process.env.FILL_SHOT2 });
  for (let i = 0; i < 6 && !(await win.locator(".ch-card", { hasText: "The lower pasture at dawn" }).count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card .ch-img")).toBeVisible();
  await win.close();

  // switch on (the default): a new harvest line goes straight on the board
  await dlg.locator("[data-cb-auto]").check();
  await page.evaluate(() => { caseData.farm.fieldLog.push({ id: "FL2", date: caseData.farm.fieldLog[0].date, what: "Picked", crop: "sweet corn" }); });
  await dlg.locator("[data-cb-fill]").click();
  await expect(dlg.locator(".cb-fillnote")).toContainText("went on the board");
  await expect(dlg.locator(".cb-posts li", { hasText: "Sweet corn" })).toContainText("Fresh today · picked by the AI");
});

test("Waiting room and Home channels (#1307) play from the Channel board window", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    ChannelBoard.addPrice(caseData, { item: "Hoof trim", price: "25", unit: "each" });
    ChannelBoard.addPost(caseData, { kind: "tip", title: "Take out the bins", channels: ["home"] });
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    Renewals.add(caseData, { title: "Truck insurance", kind: "insurance", due: day, number: "POLICY-77" });
    saveCaseState(); renderAll(); openChannelBoard();
  });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("[data-cb-genre]")).toHaveCount(3);

  const [room] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the Waiting room channel window" }).click()]);
  await room.waitForFunction(() => typeof channelState === "function");
  for (let i = 0; i < 4 && !(await room.locator(".ch-card h2").count()); i++) await room.keyboard.press("ArrowRight");
  await expect(room.locator(".ch-card h2")).toHaveText("Welcome to Three Pigs Farm");
  await expect(room.locator(".ch-card")).toContainText("We'll be right with you.");
  await room.close();

  const [home] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the Home channel window" }).click()]);
  await home.waitForFunction(() => typeof channelState === "function");
  await home.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 4 && !(await home.locator(".ch-card h2").count()); i++) await home.keyboard.press("ArrowRight");
  await expect(home.locator("#chClockBig")).toBeVisible();
  if (process.env.HOME_SHOT) await home.waitForTimeout(700), await home.screenshot({ path: process.env.HOME_SHOT });
  for (let i = 0; i < 8 && !(await home.locator(".ch-card", { hasText: "Truck insurance" }).count()); i++) await home.keyboard.press("ArrowRight");
  await expect(home.locator(".ch-card")).toContainText("Due today");
  expect(await home.evaluate(() => document.body.textContent)).not.toContain("POLICY-77");
  await home.close();
});

test("Public channel looks (#1313): the look, colour and logo chosen on the board dress the screen", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    ChannelBoard.addPrice(caseData, { item: "Eggs", price: "5", unit: "dozen" });
    ChannelBoard.addPrice(caseData, { item: "Honey", price: "9.50", unit: "jar", soldOut: true });
    ChannelBoard.addPrice(caseData, { item: "Sweet corn", price: "0.75", unit: "each", note: "Picked this morning" });
    saveCaseState(); renderAll(); openChannelBoard();
  });
  const dlg = page.locator("dialog[open]").last();
  const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 60; const x = c.getContext("2d"); x.fillStyle = "#c33"; x.beginPath(); x.arc(30, 30, 28, 0, 7); x.fill(); return c.toDataURL("image/png").split(",")[1]; });
  await dlg.locator("[data-cb-logo]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(dlg.getByAltText("Your logo")).toBeVisible();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the Farm stand channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.evaluate(() => document.body.classList.remove("is-night"));
  for (let i = 0; i < 6 && !(await win.locator(".ch-prices").count()); i++) await win.keyboard.press("ArrowRight");
  await win.keyboard.press(" ");
  await expect(win.locator("#chLogo")).toBeVisible();
  expect(await win.evaluate(() => document.body.dataset.look)).toBeUndefined();
  for (const look of ["chalkboard", "daylight", "market"]) {
    await dlg.locator("[data-cb-look]").selectOption(look);
    await expect(win.locator("body")).toHaveAttribute("data-look", look);
    const want = await page.evaluate(id => ChannelBoard.LOOKS.find(l => l.id === id).bg, look);
    const bg = await win.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const rgb = `rgb(${parseInt(want.slice(1, 3), 16)}, ${parseInt(want.slice(3, 5), 16)}, ${parseInt(want.slice(5, 7), 16)})`;
    await expect.poll(() => win.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(rgb);
    if (process.env.LOOK_SHOT) { await win.evaluate(() => document.body.classList.remove("is-night")); await win.waitForTimeout(1000); await win.screenshot({ path: `${process.env.LOOK_SHOT}-${look}.png` }); }
  }
  // the owner's colour
  await dlg.locator("[data-cb-look]").selectOption("daylight");
  await dlg.locator("[data-cb-accent]").fill("#b5121b");
  await expect.poll(() => win.evaluate(() => document.body.style.getPropertyValue("--ch-accent"))).toBe("#b5121b");
  await win.close();
});

test("Scan card (#1323): a web address set on the board plays as a QR code on the stand", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    ChannelBoard.state(caseData).name = "Three Pigs Farm";
    ChannelBoard.addPrice(caseData, { item: "Eggs", price: "5", unit: "dozen" });
    saveCaseState();
    openChannelBoard();
  });
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator("[data-cb-linkurl]").fill("mailto:someone@example.com");
  await dlg.locator("[data-cb-linksave]").click();
  await expect(dlg.locator(".notice-error")).toHaveText("The link has to be a web address (https://…).");
  await dlg.locator("[data-cb-linklabel]").fill("Scan to pay");
  await dlg.locator("[data-cb-linkurl]").fill("example.com/pay/three-pigs");
  await dlg.locator("[data-cb-linksave]").click();
  await expect(dlg.locator("[data-cb-linkoff]")).toBeVisible();
  await expect(dlg.locator("[data-cb-linkurl]")).toHaveValue("https://example.com/pay/three-pigs");
  await expect(dlg.locator(".cb-history tbody tr").first()).toContainText("Scan to pay");

  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.locator('[data-cb-genre="stand"]').getByRole("button", { name: "Open the Farm stand channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.evaluate(() => document.body.classList.remove("is-night"));
  for (let i = 0; i < 12 && !(await win.locator('.ch-card[data-seg="scan"]').count()); i++) await win.keyboard.press("ArrowRight");
  const card = win.locator('.ch-card[data-seg="scan"]');
  await expect(card.locator("h2")).toHaveText("Scan to pay");
  await expect(card).toContainText("example.com");
  // a real code: square, with the three corner finders, drawn dark on white
  const qr = await card.locator(".ch-qr svg").evaluate(svg => ({ label: svg.getAttribute("aria-label"), box: svg.getAttribute("viewBox"), cells: (svg.querySelector("path").getAttribute("d").match(/M/g) || []).length, w: Math.round(svg.getBoundingClientRect().width), h: Math.round(svg.getBoundingClientRect().height) }));
  expect(qr.label).toBe("QR code: example.com");
  expect(qr.cells).toBeGreaterThan(150);
  expect(qr.w).toBe(qr.h);
  expect(qr.w).toBeGreaterThan(180);
  const bits = await page.evaluate(() => ChannelBoard.read(caseData).link.qr);
  const [n, grid] = [Number(bits.split(":")[0]), bits.split(":")[1]];
  const finder = (r, c) => [0, 1, 2, 3, 4, 5, 6].every(i => grid[r * n + c + i] === "1" && grid[(r + 6) * n + c + i] === "1" && grid[(r + i) * n + c] === "1");
  expect(finder(0, 0) && finder(0, n - 7) && finder(n - 7, 0)).toBe(true);
  if (process.env.QR_SHOT) await win.waitForTimeout(1500);
  if (process.env.QR_SHOT) await win.screenshot({ path: process.env.QR_SHOT });

  // the agent tool takes it off
  const off = await page.evaluate(async () => {
    const t = AgentTools.get ? AgentTools.get("channel_board") : AgentTools.list().find(x => x.name === "channel_board");
    const r = await t.run({ set_link: { url: "" } }, { claimEdit: () => "", fail: error => ({ error }), inPool: false });
    return { step: r.step, link: ChannelBoard.read(caseData).link || null };
  });
  expect(off).toEqual({ step: "Took the Scan card off the channel board", link: null });
});
