// Tools other modules register for the agent (agent-tool-registry.js): each presses the same button a person can.
// Here the agent runs Find response on the facts, and a subagent limited to that one tool does it from inside the
// shared subagent pool without waiting for itself. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  const c = caseData;
  c.partyRole = "PLAINTIFF";
  c.timeline = [
    { date: "", event: "Admit that you received Invoice #1042 on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF" }
  ];
  c.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Denied." }
  ] }];
  normalizeCaseData(); saveCaseState(); renderAll();
  setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 1 });
};

// Find response's own requests carry a response_format (fakeModel would answer those as an exhibit description)
async function routeFinder(page) {
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format) return route.fallback();
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: finder(body) });
  });
}
const finder = body => {
  const user = body.messages[1].content;
  const out = /Invoice #1042/.test(user.split("\n")[1])
    ? { found: true, response: "Admitted.", status: "Admitted", page: "Defendant's Responses, Pg 1", reason: "Response to Request No. 1." }
    : { found: true, response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2", reason: "Response to Request No. 2." };
  return sse.text(JSON.stringify(out));
};

test("the agent runs Find response on the facts; the suggestions wait under each fact for the user", async ({ page }) => {
  const model = await fakeModel(page);
  await routeFinder(page);
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let toolResult = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["find_responses", { kind: "admissions" }]]);
    toolResult = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Found both responses; review them under each fact.");
  };
  await page.fill("#chatInput", "Find the missing responses to our requests for admission");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  expect(model.requests[0].tools.map(t => t.function.name)).toEqual(expect.arrayContaining(["find_responses", "suggest_board_connections", "check_privilege", "ingest_complaint", "read_answer"]));
  expect(model.requests[0].messages[0].content).toMatch(/More tools:\n- find_responses:/);
  expect(toolResult.results.map(r => [r.number, r.state, r.status])).toEqual([[1, "found", "Admitted"], [2, "found", "Denied"]]);
  await expect(page.locator("#chatMessages .chat-step")).toContainText([/Find response on 2 facts: 2 found, shown under each for review/]);
  // Not accepted: the user does that
  await expect(page.locator("#timelineList .find-response.is-found")).toHaveCount(2);
  expect(await page.evaluate(() => caseData.timeline.map(t => t.response || ""))).toEqual(["", ""]);
});

test("a subagent given only find_responses uses it from inside the pool, and accepts when told to", async ({ page }) => {
  const model = await fakeModel(page);
  await routeFinder(page);
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let subTools = null, parentResult = null;
  model.script = (toolResults, body) => {
    if (/You are subagent 1 of 1/.test(body.messages[0].content)) {
      subTools = body.tools.map(t => t.function.name);
      if (toolResults === 0) return sse.toolCalls([["find_responses", { kind: "admissions", numbers: [2], accept: true }]]);
      return sse.text("Filled in fact 2: Denied.");
    }
    if (toolResults === 0) return sse.toolCalls([["run_subagents", { tasks: [{ title: "Fact 2", instructions: "Find and fill in the response to fact 2.", tools: ["find_responses", "no_such_tool"] }] }]]);
    parentResult = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Done.");
  };
  await page.fill("#chatInput", "Fill in fact 2's response");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  // Its actions are just the one it was given; it can still read the case
  expect(subTools).toContain("find_responses");
  expect(subTools).toContain("get_timeline");
  expect(subTools).not.toContain("add_timeline_event");
  expect(subTools).not.toContain("run_subagents");
  expect(parentResult.subagents[0]).toMatchObject({ title: "Fact 2", status: "done", summary: "Filled in fact 2: Denied.", unknownTools: ["no_such_tool"] });
  expect(parentResult.subagents[0].changes[0]).toMatch(/Find response on 1 fact: 1 found, 1 filled in/);
  expect(await page.evaluate(() => [caseData.timeline[1].response, caseData.timeline[1].status, caseData.timeline[1].responseSource])).toEqual(["Denied.", "Denied", "Defendant's Responses, Pg 2"]);
  await expect(page.locator("#subagentPanel")).toHaveCount(0);
});

test("responses the agent finds while reading wait under their requests; one not word for word is sent back", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let toolResult = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["propose_responses", { kind: "admissions", responses: [
      { number: 2, response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2", reason: "Follows Request No. 2." },
      { number: 1, response: "Defendant admits everything.", status: "Admitted", page: "Defendant's Responses, Pg 1" }
    ] }]]);
    toolResult = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("One response is waiting for you.");
  };
  await page.fill("#chatInput", "Find their responses to our requests for admission");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  expect(toolResult.suggested).toBe(1);
  expect(toolResult.rejected.map(r => r.number)).toEqual([1]);
  await expect(page.locator("#chatMessages .chat-step")).toContainText([/Suggested 1 response to facts: review each under its request \(1 not word for word, sent back\)/]);
  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  await expect(rfa2.locator(".find-response.is-found")).toContainText("Denied.");
  await rfa2.getByRole("button", { name: "Accept" }).click();
  expect(await page.evaluate(() => [caseData.timeline[1].response, caseData.timeline[1].responseSource])).toEqual(["Denied.", "Defendant's Responses, Pg 2"]);
});
