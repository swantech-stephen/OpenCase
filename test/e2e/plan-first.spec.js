// Plan first (#575): a big job gets a plan to edit, run step by step (each step a subagent with only its tools),
// retry a failed step alone, and save as a routine
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("A big job shows a plan; it is edited, run step by step with each step's own tools, retried and saved", async ({ page }) => {
  const model = await fakeModel(page);
  let failSecond = true;
  await page.route(/localhost:1234/, async route => {
    const url = route.request().url();
    const body = JSON.parse(route.request().postData() || "{}");
    if (url.endsWith("/models")) return route.fallback();
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "agent_plan") {
      model.requests.push(body);
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ steps: [
        { title: "Record the dates", instructions: "Add the payment date to the chronology.", tools: ["add_timeline_event", "not_a_tool"], documents: ["Exhibit 1"] },
        { title: "Sum up", instructions: "Say what is left.", tools: [], documents: [] },
        { title: "Extra step", instructions: "Something not needed.", tools: [], documents: [] }
      ] }) }]) });
    }
    if (failSecond && /You are subagent 1 of 1, .*"Sum it up"/.test((body.messages && body.messages[0] && body.messages[0].content) || "")) {
      model.requests.push(body);
      return route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"model crashed"}' });
    }
    return route.fallback();
  });
  await openApp(page);
  await page.evaluate(async () => {
    const c = createEmptyCase();
    c.documents = [{ id: "Exhibit 1", tags: ["evidence"], pages: [{ rawText: "Paid on May 1, 2026." }] }];
    await idbKeyval.set(caseStorageKey, { caseData: c });
  });
  await openApp(page);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  await expect(page.locator("#chatPlanFirst")).toHaveValue("big");

  model.script = (toolResults, body) => {
    const system = body.messages[0].content;
    if (/"Record the dates"/.test(system)) {
      return toolResults === 0 ? sse.toolCalls([["add_timeline_event", { date: "May 1, 2026", event: "Payment made." }]]) : sse.text("Added the payment date.");
    }
    if (/"Sum it up"/.test(system)) return sse.text("Nothing else is left.");
    return sse.text("Should not be asked.");
  };

  await page.fill("#chatInput", "check every response against the filings");
  await page.press("#chatInput", "Enter");
  const plan = page.locator(".chat-plan");
  await expect(plan.locator(".plan-step")).toHaveCount(3);
  await expect(plan).toContainText("3 steps, about");
  await expect(plan.locator(".plan-step").first()).toContainText("Left out tools that don't exist: not_a_tool");
  await expect(plan.locator(".plan-step").first().locator("input").nth(2)).toHaveValue("Exhibit 1");
  // Nothing ran yet: only the planning request went out
  expect(model.requests.filter(r => !r.response_format).length).toBe(0);

  // Edit: remove the extra step, rename step 2, move it up and back
  await plan.locator(".plan-step").nth(2).getByRole("button", { name: "Remove step 3" }).click();
  await expect(plan.locator(".plan-step")).toHaveCount(2);
  await plan.locator(".plan-step").nth(1).locator("input").first().fill("Sum it up");
  await plan.locator(".plan-step").nth(1).locator("input").first().blur();
  await plan.getByRole("button", { name: "Move step 2 up" }).click();
  await expect(plan.locator(".plan-step").first().locator("input").first()).toHaveValue("Sum it up");
  await plan.getByRole("button", { name: "Move step 1 down" }).click();
  await expect(plan.locator(".plan-step").first().locator("input").first()).toHaveValue("Record the dates");

  // Run: step 1 does its work with only its tool; step 2 fails and the plan stops there
  await plan.getByRole("button", { name: "Run plan" }).click();
  await expect(plan.locator(".plan-step").nth(1)).toHaveClass(/is-failed/, { timeout: 20_000 });
  await page.waitForFunction(() => !window.caseChatRun);
  await expect(plan.locator(".plan-step").first()).toHaveClass(/is-done/);
  await expect(plan.locator(".plan-step").first()).toContainText("Added the payment date.");
  const firstStep = model.requests.filter(r => !r.response_format && /"Record the dates"/.test(r.messages[0].content));
  expect(firstStep.length).toBeGreaterThan(0);
  const toolNames = firstStep[0].tools.map(t => t.function.name);
  expect(toolNames).toContain("add_timeline_event");
  for (const other of ["propose_responses", "run_subagents", "delete_timeline_event", "edit_timeline_event"]) expect(toolNames).not.toContain(other);
  expect(firstStep[0].messages[1].content).toContain("Read these documents: Exhibit 1.");
  expect(await page.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Payment made."]);

  // Retry only the failed step: it is told what step 1 found, and gets no action tools at all
  failSecond = false;
  await plan.getByRole("button", { name: "Retry this step" }).click();
  await expect(plan.locator(".plan-step").nth(1)).toHaveClass(/is-done/, { timeout: 20_000 });
  await page.waitForFunction(() => !window.caseChatRun);
  const second = model.requests.filter(r => !r.response_format && /"Sum it up"/.test(r.messages[0].content) && r.tools);
  const last = second[second.length - 1];
  expect(last.messages[1].content).toContain("Record the dates: Added the payment date.");
  expect(last.tools.map(t => t.function.name)).not.toContain("add_timeline_event");
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);
  await expect(plan.getByRole("button", { name: /Run (plan|the rest)/ })).toHaveCount(0);

  // Save as a routine: it is listed with the playbooks, one run_plan_step per step
  const saved = await page.evaluate(() => {
    const id = caseData.chatMessages.find(m => m.kind === "plan").id;
    const pb = savePlanAsRoutine(id, "Response check");
    return { id: pb.id, steps: Playbooks.find("Response check").steps.map(s => [s.tool, s.args.title, s.args.tools]) };
  });
  expect(saved.steps).toEqual([["run_plan_step", "Record the dates", ["add_timeline_event"]], ["run_plan_step", "Sum it up", []]]);
  if (process.env.SHOT) {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.click("#chatExpandBtn");
    await page.evaluate(() => { document.querySelectorAll(".toast, .notify").forEach(t => t.remove()); document.querySelector(".chat-plan").scrollIntoView(); });
    await page.locator("#chatWidgetPanel").screenshot({ path: process.env.SHOT });
  }
});

test("Never skips the plan, and a small request isn't planned", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = () => sse.text("Done at once.");
  await page.fill("#chatInput", "what is the date of Exhibit 2?");
  await page.press("#chatInput", "Enter");
  await expect(page.locator("#chatMessages")).toContainText("Done at once.");
  await page.selectOption("#chatPlanFirst", "never");
  await page.fill("#chatInput", "check every response against the filings");
  await page.press("#chatInput", "Enter");
  await expect(page.locator("#chatMessages .chat-msg-assistant")).toHaveCount(2);
  await expect(page.locator(".chat-plan")).toHaveCount(0);
  expect(model.requests.some(r => r.response_format)).toBe(false);
  await page.reload();
  await page.click("#chatLauncher");
  await expect(page.locator("#chatPlanFirst")).toHaveValue("never");
});
