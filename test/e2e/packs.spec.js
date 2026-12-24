// Packs: a set of tools is out of the menus, the palette and the AI's tools until the matter turns it on
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("an off pack is out of the menus; the Packs window and the palette turn it on", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  // A new lawsuit: the everyday-dispute tools and farm records are off, trial is on
  await expect(page.locator("#situationsBtn")).toBeHidden();
  expect(await page.evaluate(() => Packs.list(caseData).filter(p => p.on).map(p => p.id))).toEqual(["discovery", "procedure", "motions", "trial", "judgment"]);
  expect(await page.evaluate(() => document.querySelectorAll("#situationLibrary .slib-item.pack-off").length)).toBeGreaterThan(100);

  // Ctrl+K still finds a tool in an off pack, and offers to turn the pack on
  const cmd = await page.evaluate(() => commandPaletteCommands().filter(c => c.label === "Security deposit").map(c => c.group));
  expect(cmd).toEqual(["Everyday disputes pack (off)"]);
  await page.evaluate(() => { commandPaletteCommands().find(c => c.label === "Security deposit").run(); });
  const ask = page.locator("dialog.app-dialog").filter({ hasText: "Turn on Everyday disputes?" });
  await expect(ask).toContainText("off for this matter");
  await ask.getByRole("button", { name: "Turn on Everyday disputes" }).click();
  await expect(page.locator("dialog[open]").filter({ hasText: "Security deposit" }).first()).toBeVisible();
  expect(await page.evaluate(() => [caseData.packs.disputes, document.querySelectorAll("#situationLibrary .slib-item.pack-off").length])).toEqual([true, 0]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#situationsBtn")).toBeVisible();

  // The Packs window: trial off takes its headings out of Motions & trial
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openPacks(); });
  const dlg = page.locator("dialog.app-dialog").filter({ has: page.locator(".packs") });
  await expect(dlg.locator(".packs-item")).toHaveCount(8);
  await expect(dlg.locator('[data-pack="disputes"]')).toBeChecked();
  if (process.env.PACKS_SHOT) await page.screenshot({ path: process.env.PACKS_SHOT });
  await dlg.locator('[data-pack="trial"]').uncheck();
  await dlg.getByRole("button", { name: "Done" }).click();
  const menu = page.locator("#workspace details.menu").filter({ has: page.locator("summary", { hasText: "Motions & trial" }) });
  await menu.locator("summary").click();
  await expect(menu.locator(".menu-heading", { hasText: "Getting ready for trial" })).toBeHidden();
  await expect(menu.locator(".menu-heading", { hasText: "Summary judgment" })).toBeVisible();
  await expect(menu.locator(".menu-item", { hasText: "Trial notebook" })).toBeHidden();
  // Case channel is under At trial but is the core's (the Records menu has it too): it stays, and so does its heading
  await expect(menu.locator(".menu-heading", { hasText: "At trial" })).toBeVisible();
  await expect(menu.locator(".menu-item", { hasText: "Case channel" })).toBeVisible();
  await expect(menu.locator(".menu-item", { hasText: "Live trial" })).toBeHidden();
  // The choice is the matter's and is saved with it
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true);
  expect(await page.evaluate(() => [Packs.isOn(caseData, "trial"), Packs.isOn(caseData, "disputes")])).toEqual([false, true]);
});

test("the AI isn't offered an off pack's tools, and can turn a pack on", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => (toolResults === 0 ? sse.toolCalls([["find_tools", { need: "security deposit landlord kept" }]])
    : toolResults === 1 ? sse.toolCalls([["manage_packs", { turn_on: "disputes" }]]) : sse.text("Everyday disputes is on."));
  await page.fill("#chatInput", "My landlord kept my security deposit");
  await page.press("#chatInput", "Enter");
  await expect(page.locator("#chatMessages .chat-step").filter({ hasText: "Turned on the Everyday disputes pack" })).toBeVisible();
  const offered = model.requests[0].tools.map(t => t.function.name);
  expect(offered).not.toContain("security_deposit");
  const found = JSON.parse(model.requests[1].messages.filter(m => m.role === "tool").pop().content);
  expect(JSON.stringify(found)).not.toContain("security_deposit");
  expect(await page.evaluate(() => caseData.packs.disputes)).toBe(true);

  // From the next message on, its tools are there to find
  model.script = toolResults => (toolResults === 0 ? sse.toolCalls([["find_tools", { need: "security deposit landlord kept" }]]) : sse.text("Found it."));
  await page.fill("#chatInput", "Now help with the security deposit");
  await page.press("#chatInput", "Enter");
  await expect(page.locator("#chatMessages .chat-msg-assistant .chat-msg-content").last()).toHaveText("Found it.");
  const last = model.requests[model.requests.length - 1];
  expect(JSON.stringify(last.messages.filter(m => m.role === "tool").pop().content) + JSON.stringify(last.tools.map(t => t.function.name))).toContain("security_deposit");
});
