// AI calls that hit trouble: a busy server is tried again, a reply that isn't JSON is asked for once more,
// a last stream line with no newline isn't lost, Stop cuts off a model that has gone quiet, and a subagent
// that fails stays listed in the Subagents panel until dismissed. Against a scripted fake model.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("a busy server is tried again, and the chat still answers", async ({ page }) => {
  const model = await fakeModel(page);
  let chats = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    if (++chats === 1) return route.fulfill({ status: 503, body: "Model is loading" });
    return route.fallback();
  });
  model.script = () => sse.text("The deadline is June 3.");
  await openApp(page);
  await page.click("#chatLauncher");
  await page.fill("#chatInput", "When is the deadline?");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  await expect(page.locator("#chatMessages")).toContainText("The deadline is June 3.");
  expect(chats).toBe(2);
});

test("a reply that isn't JSON is asked for again, with the model told why; a last line with no newline is read", async ({ page }) => {
  await fakeModel(page);
  const bodies = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    bodies.push(body);
    const reply = bodies.length === 1 ? "Sure! Here is the answer: {verdict: maybe" : JSON.stringify({ verdict: "yes" });
    // No newline after the last line, and no [DONE]
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}` });
  });
  await openApp(page);
  const out = await page.evaluate(() => streamFetchJSON({ messages: [{ role: "user", content: "Answer in JSON" }], temperature: 0 }, "Test call"));
  expect(out).toEqual({ verdict: "yes" });
  expect(bodies).toHaveLength(2);
  const second = bodies[1].messages;
  expect(second[1]).toMatchObject({ role: "assistant", content: "Sure! Here is the answer: {verdict: maybe" });
  expect(second[2].content).toMatch(/only the JSON object/);
});

test("Stop cuts off a model that has gone quiet mid-reply", async ({ page }) => {
  await fakeModel(page);
  let started = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async () => { started++; /* never answers */ });
  await openApp(page);
  await page.click("#chatLauncher");
  await page.fill("#chatInput", "Summarize the case");
  await page.press("#chatInput", "Enter");
  await expect.poll(() => started).toBe(1);
  await page.click("#chatStopBtn");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 5_000 });
  await expect(page.locator("#chatMessages")).toContainText("Stopped");
  expect(started).toBe(1);   // a stop isn't retried
});

test("a subagent that fails stays in the Subagents panel with its error until dismissed", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    await agentPool.run(async () => "fine", { label: "Works" });
    await agentPool.run(async () => { throw new Error("LM Studio HTTP 400: context length exceeded"); }, { label: "Find response · No. 4" }).catch(() => {});
  });
  const panel = page.locator("#subagentPanel");
  await expect(panel).toContainText("1 failed");
  await panel.locator(".subagent-pill").click();
  await expect(panel.locator(".subagent-failed")).toContainText("Find response · No. 4");
  await expect(panel.locator(".subagent-failed")).toContainText("context length exceeded");
  await panel.getByRole("button", { name: "Dismiss failures" }).click();
  await expect(panel).toHaveCount(0);
});
