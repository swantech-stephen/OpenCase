// The agent's per-message limits are set in AI settings, and each can be lifted (Unlimited)
const { test, expect, openApp, fixture, fakeModel, sse } = require("./helpers");

test("AI settings set the agent's limits; a run stops at a lowered limit and runs past the default when unlimited", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", fixture("notes.txt"));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });

  // Defaults show; lower changes to 2
  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#agentLimit-edits")).toHaveValue("100");
  await expect(page.locator("#agentLimit-steps")).toHaveValue("30");
  await page.fill("#agentLimit-edits", "2");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0); // saving is async; typing in the chat waits for the dialog to close
  expect(await page.evaluate(() => agentLimits().edits)).toBe(2);

  const events = n => Array.from({ length: n }, (_, i) => ["add_timeline_event", { date: `May ${i + 1}, 2026`, event: `Event ${i + 1}`, exhibits: [] }]);
  let systemPrompt = "";
  model.script = (toolResults, body) => {
    systemPrompt = body.messages[0].content;
    return toolResults === 0 ? sse.toolCalls(events(3)) : sse.text("Done.");
  };
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  await page.fill("#chatInput", "Add three events");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(2);
  expect(systemPrompt).toContain("make at most 2 other changes");
  await expect(page.locator("#chatMessages")).toContainText("you can raise it in AI settings");

  // Unlimited changes and steps: 120 changes (past the default 100) all go through
  await page.evaluate(() => { openAiSettings(); });
  await page.check("#agentLimitOff-edits");
  await expect(page.locator("#agentLimit-edits")).toBeDisabled();
  await page.check("#agentLimitOff-steps");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0); // saving is async; typing in the chat waits for the dialog to close
  expect(await page.evaluate(() => { const l = agentLimits(); return [l.edits === Infinity, l.steps === Infinity, l.reanalyses]; })).toEqual([true, true, 6]);
  await page.evaluate(() => { caseData.timeline = []; });
  model.script = (toolResults, body) => {
    systemPrompt = body.messages[0].content;
    // Count only this message's tool results: the earlier run's may still be in the thread
    const fresh = body.messages.slice(body.messages.map(m => m.role).lastIndexOf("user")).filter(m => m.role === "tool").length;
    return fresh === 0 ? sse.toolCalls(events(120)) : sse.text("Done.");
  };
  await page.fill("#chatInput", "Add 120 events");
  await page.press("#chatInput", "Enter");
  // The run may not have started yet when this is first checked, so wait for its result rather than for no run
  await expect.poll(() => page.evaluate(() => caseData.timeline.length), { timeout: 60_000 }).toBe(120);
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 60_000 });
  expect(systemPrompt).toContain("make as many other changes as the task needs");

  // Reopening shows them ticked
  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#agentLimitOff-edits")).toBeChecked();
  await expect(page.locator("#agentLimitOff-reanalyses")).not.toBeChecked();
});
