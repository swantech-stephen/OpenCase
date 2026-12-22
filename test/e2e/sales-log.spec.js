// Sales log (#1320): sales tapped on the Stand board phone app wait for Accept, land in the sales log with the price
// at the time, and the window adds, changes, totals and downloads them. The agent tool reads the same log.
const { test, expect, openApp } = require("./helpers");

test("Sales log: tap sales on the phone, accept them, add one by hand, totals and the agent tool", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    ChannelBoard.addPrice(caseData, { item: "Eggs", price: "5", unit: "dozen" });
    ChannelBoard.addPrice(caseData, { item: "Honey", price: "9.50", unit: "jar" });
    saveCaseState();
  });
  await page.locator("#phoneAppsBtn").click();
  const apps = page.locator("dialog[open]").last();
  await apps.locator(".pa-app-card[data-app='stand'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#sbSold li")).toHaveCount(2);
  await expect(phone.locator("#sbRecord")).toBeDisabled();
  const eggs = phone.locator("#sbSold li", { hasText: "Eggs" }), honey = phone.locator("#sbSold li", { hasText: "Honey" });
  await eggs.locator("[data-more]").click();
  await eggs.locator("[data-more]").click();
  await eggs.locator("[data-more]").click();
  await eggs.locator("[data-less]").click();
  await honey.locator("[data-more]").click();
  await expect(phone.locator("#sbSoldTotal")).toHaveText("This sale: $19.50");
  await phone.locator("input[name=sbPaid][value=card]").check({ force: true });
  if (process.env.SL_PHONE) await phone.screenshot({ path: process.env.SL_PHONE, fullPage: true });
  await phone.locator("#sbRecord").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(2);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#sbDay")).toHaveText("Recorded on this phone today: 3 items, $19.50.");
  await expect(phone.locator("#sbSoldTotal")).toHaveText("");
  await phoneCtx.close();

  // they wait for Accept; nothing is in the log yet, and the board didn't take them
  const waiting = await page.evaluate(async () => { const box = await fetchCompanionInbox(); await new Promise(r => setTimeout(r, 400)); return { kinds: (await fetchCompanionInbox()).items.map(i => i.kind), ids: box.items.map(i => i.id), log: Sales.read(caseData).length }; });
  expect(waiting.kinds).toEqual(["sale", "sale"]);
  expect(waiting.log).toBe(0);
  const out = await page.evaluate(async ids => { const r = []; for (const id of ids) r.push(await acceptCompanionItem(id)); return r; }, waiting.ids);
  expect(out.map(r => r.names[0])).toEqual(["a sale: 2 × Eggs, $10.00", "a sale: 1 × Honey, $9.50"]);
  expect(await page.evaluate(async () => (await fetchCompanionInbox()).items.length)).toBe(0);
  await page.keyboard.press("Escape");

  // the window
  await page.evaluate(() => { openSalesLog(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("[data-sl-today]")).toHaveText("$19.50");
  await expect(dlg.locator("[data-sl-entries] tbody tr")).toHaveCount(2);
  await expect(dlg.locator("[data-sl-entries] tbody tr").first()).toContainText("From the phone");
  await dlg.locator("[data-sl-save]").click();
  await expect(dlg.locator(".sl-error")).toHaveText("Say what was sold.");
  await dlg.locator("[data-sl-item]").fill("eggs");
  await expect(dlg.locator("[data-sl-price]")).toHaveValue("5.00");   // from the price list
  await dlg.locator("[data-sl-qty]").fill("4");
  await dlg.locator("[data-sl-save]").click();
  await expect(dlg.locator("[data-sl-today]")).toHaveText("$39.50");
  await expect(dlg.locator("[data-sl-totals] tbody tr")).toHaveCount(1);
  await expect(dlg.locator("[data-sl-totals] tbody tr")).toContainText("cash $20.00 · card $19.50");
  // change one
  await dlg.locator("[data-sl-entries] tbody tr", { hasText: "Honey" }).locator("[data-sl-edit]").click();
  await dlg.locator("[data-sl-qty]").fill("2");
  await dlg.locator("[data-sl-save]").click();
  await expect(dlg.locator("[data-sl-month]")).toHaveText("$49.00");
  await dlg.locator("[data-sl-view=items]").click();
  await expect(dlg.locator("[data-sl-totals] tbody tr").first()).toContainText("Eggs");
  await expect(dlg.locator("[data-sl-totals] tbody tr").first()).toContainText("$30.00");
  await expect(dlg.locator("[data-sl-totals] tbody tr").first()).toContainText("6 sold");
  if (process.env.SL_SHOT) await dlg.screenshot({ path: process.env.SL_SHOT });
  const [file] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-sl-csv]").click()]);
  expect(file.suggestedFilename()).toBe("sales-log.csv");
  // remove one
  await dlg.locator("[data-sl-entries] tbody tr", { hasText: "Honey" }).locator("[data-sl-remove]").click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Remove" }).click();
  await expect(dlg.locator("[data-sl-entries] tbody tr")).toHaveCount(2);

  // the agent tool reads and adds to the same log; with no price it uses the price list
  const tool = await page.evaluate(async () => {
    const ctx = { claimEdit: () => "", fail: error => ({ error }), inPool: false };
    const t = AgentTools.get("sales_log");
    const added = await t.run({ add: { item: "honey", qty: 1 } }, ctx);
    const none = await t.run({ add: { item: "Jam" } }, ctx);
    const read = await t.run({}, ctx);
    return { step: added.step.replace(/ on \d{4}-\d\d-\d\d$/, ""), none: none.error, sales: read.result.sales, top: read.result.items[0], by: Sales.list(caseData)[0].by };
  });
  expect(tool.step).toBe("Sales log: 1 × Honey, $9.50");
  expect(tool.none).toContain("isn't on the price list");
  expect(tool.sales).toBe(3);
  expect(tool.top).toEqual({ item: "Eggs", qty: 6, total: "$30.00" });
  expect(tool.by).toBe("agent");
});
