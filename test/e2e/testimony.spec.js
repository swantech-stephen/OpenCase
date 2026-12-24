// My statements and Case memory (#451): what the person tells the chat is kept word for word, the agent's
// remember note waits for Keep, and the next request carries both. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("the chat keeps what you said, the agent proposes a note you keep, and the next request has both", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); normalizeCaseData(); saveCaseState(); renderAll(); });
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = (toolResults) => toolResults === 0
    ? sse.toolCalls([["remember", { note: "The property manager, Dale, is the landlord's brother", source: "your message today" }]])
    : sse.text("Noted. When did you first report the leak?");
  const said = "My landlord changed the locks on May 3 while I was at work. His brother Dale manages the building and he was there.";
  await page.fill("#chatInput", said);
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  // Saved word for word; the note is only proposed
  expect(await page.evaluate(() => caseData.testimony.map(s => [s.text, s.source]))).toEqual([[said, "chat"]]);
  const offer = page.locator("#chatMessages .chat-memory-offer");
  await expect(offer).toContainText("Dale, is the landlord's brother");
  expect(await page.evaluate(() => Testimony.kept(caseData).length)).toBe(0);
  await offer.getByRole("button", { name: "Keep" }).click();
  await expect(offer).toContainText("Kept in Case memory");
  // Saving what you said isn't one of the agent's changes to undo
  await expect(page.locator("#chatMessages .chat-undo-offer")).toHaveCount(0);

  // A request is not testimony
  model.script = () => sse.text("Here is a draft.");
  await page.fill("#chatInput", "Draft a letter asking for the new key");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(await page.evaluate(() => caseData.testimony.length)).toBe(1);
  const system = model.requests[model.requests.length - 1].messages[0].content;
  expect(system).toContain("CASE MEMORY");
  expect(system).toContain("Dale, is the landlord's brother");
  expect(system).toContain("WHAT THE USER HAS ALREADY TOLD YOU");
  expect(system).toContain("changed the locks on May 3");

  // The panel: the statement, an added one, an edit, and the note
  await page.evaluate(() => { openTestimony(); });
  const dlg = page.locator(".app-dialog:has(.ts)");
  await expect(dlg.locator(".ts-item")).toHaveCount(1);
  await expect(dlg.locator(".ts-item").first()).toContainText("changed the locks on May 3");
  await dlg.locator(".ts-new summary").click();
  await dlg.locator(".ts-new-text").fill("I reported the leak to Dale by text on April 2.");
  await dlg.locator(".ts-add").click();
  await expect(dlg.locator(".ts-item")).toHaveCount(2);
  await expect(dlg.locator(".ts-item").first()).toContainText("reported the leak");
  // What is typed here is a Testify note (#1428): it shows on the sheet, and is changed in Testify
  await expect(dlg.locator(".ts-item .ts-source").first()).toHaveText("Testify");
  await expect(dlg.locator(".ts-item").first().getByRole("button", { name: "Open in Testify (T1)" })).toBeVisible();
  expect(await page.evaluate(() => [caseData.testify.length, caseData.testify[0].text, caseData.testify[0].ref, caseData.testimony.length])).toEqual([1, "I reported the leak to Dale by text on April 2.", "My statements", 1]);
  await dlg.locator(".ts-search").fill("leak");
  await expect(dlg.locator(".ts-item")).toHaveCount(1);
  await dlg.locator(".ts-search").fill("");
  await dlg.locator(".ts-item").nth(1).getByRole("button", { name: "Edit" }).click();
  await dlg.locator(".ts-edit-text").fill("My landlord changed the locks on May 3, 2026 while I was at work.");
  await dlg.locator(".ts-save").click();
  await expect(dlg.locator(".ts-item").nth(1)).toContainText("May 3, 2026");
  await expect(dlg.locator(".ts-note")).toHaveCount(1);
  await dlg.locator(".ts-note-new").fill("Exhibit 3 photos are from the bedroom ceiling");
  await dlg.locator(".ts-note-add").click();
  await expect(dlg.locator(".ts-note")).toHaveCount(2);
  if (process.env.TS_SHOT) await page.screenshot({ path: process.env.TS_SHOT });
  await dlg.getByRole("button", { name: "Close" }).click();
  expect(await page.evaluate(() => Testimony.counts(caseData))).toEqual({ statements: 2, notes: 2, pending: 0 });
});

test("the agent reads your statements back with read_my_statements", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    Testimony.record(caseData, "I paid the rent by check on the first of every month.", { source: "typed", force: true });
    caseData.interview = { turns: [{ role: "q", text: "What happened with the roof?", at: 1 }, { role: "a", text: "It leaked into my bedroom every time it rained in March.", at: 2 }] };
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.click("#chatLauncher");
  let result = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["read_my_statements", { query: "roof leaked" }]]);
    result = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("You said it leaked in March.");
  };
  await page.fill("#chatInput", "What did I say about the roof leaking?");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(model.requests[0].tools.map(t => t.function.name)).toContain("read_my_statements");
  expect(result.total).toBe(2);
  expect(result.statements[0]).toMatchObject({ source: "Case interview", question: "What happened with the roof?", text: "It leaked into my bedroom every time it rained in March." });
});
