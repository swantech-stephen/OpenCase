// The agent says little and offers next steps as buttons: suggest_next puts them under the reply, and a button
// sends its message like typing it
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("next steps come as buttons under the reply; clicking one sends it", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.click("#chatLauncher");
  model.script = toolResults => (toolResults === 0
    ? sse.toolCalls([["suggest_next", { options: [{ label: "List the documents", prompt: "List every document in the case." }, { label: "Check the dates", prompt: "Check the deadlines." }] }]])
    : sse.text("Nothing is in the case yet."));
  await page.fill("#chatInput", "Where do things stand?");
  await page.press("#chatInput", "Enter");

  const chips = page.locator("#chatMessages .chat-suggestions .chat-chip");
  await expect(chips).toHaveText(["List the documents", "Check the dates"]);
  await expect(page.locator("#chatMessages .chat-msg-assistant .chat-msg-content").last()).toHaveText("Nothing is in the case yet.");
  // The model was told to keep it short and was offered the tool, in Ask mode too
  const first = model.requests[0];
  expect(first.messages[0].content).toContain("one or two short paragraphs");
  expect(first.tools.map(t => t.function.name)).toContain("suggest_next");
  if (process.env.SUG_SHOT) await page.locator("#chatWidgetPanel").screenshot({ path: process.env.SUG_SHOT });

  model.script = () => sse.text("There are none.");
  await chips.first().click();
  await expect(page.locator("#chatMessages .chat-msg-user .chat-msg-content").last()).toHaveText("List every document in the case.");
  await expect(page.locator("#chatMessages .chat-msg-assistant .chat-msg-content").last()).toHaveText("There are none.");
  // Only the last reply carries buttons
  await expect(page.locator("#chatMessages .chat-suggestions")).toHaveCount(0);
});
