// The agent hands each item to its own subagent: a fresh conversation for one task, whose summary comes back to it
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("Agent runs one subagent per task and gets their summaries back", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async () => { await idbKeyval.set(caseStorageKey, { caseData: createEmptyCase() }); });
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let parentResult = null;
  model.script = (toolResults, body) => {
    const system = body.messages[0].content;
    const sub = system.match(/You are subagent (\d) of 2/);
    if (sub) {
      if (toolResults === 0) return sse.toolCalls([["add_timeline_event", { date: `Mar ${sub[1]}, 2026`, event: `Fact from task ${sub[1]}.` }]]);
      return sse.text(`Added the fact for task ${sub[1]}.`);
    }
    if (toolResults === 0) return sse.toolCalls([["run_subagents", { tasks: [
      { title: "First item", instructions: "Handle the first item." },
      { title: "Second item", instructions: "Handle the second item." }
    ] }]]);
    parentResult = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Done. Both items handled.");
  };
  await page.fill("#chatInput", "Handle both items, one subagent each");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  // The parent gets the summaries; subagents get their own task only and can't start subagents themselves
  expect(parentResult.subagents.map(s => [s.title, s.status, s.summary])).toEqual([
    ["First item", "done", "Added the fact for task 1."],
    ["Second item", "done", "Added the fact for task 2."]
  ]);
  const subRequests = model.requests.filter(r => /You are subagent/.test(r.messages[0].content));
  expect(subRequests.length).toBe(4);
  for (const r of subRequests) {
    expect(r.tools.map(t => t.function.name)).not.toContain("run_subagents");
    expect(r.messages[1].content).toMatch(/^Handle the (first|second) item\.$/);
  }
  expect(model.requests[0].tools.map(t => t.function.name)).toContain("run_subagents");

  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Started 2 subagents: First item, Second item/,
    /Fact from task 1/,
    /^Subagent 1\/2 · First item: done/,
    /Fact from task 2/,
    /^Subagent 2\/2 · Second item: done/
  ]);
  await expect(page.locator("#chatMessages")).toContainText("Both items handled");
  expect(await page.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Fact from task 1.", "Fact from task 2."]);
});
