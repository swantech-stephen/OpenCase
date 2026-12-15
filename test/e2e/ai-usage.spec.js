// AI usage meter (issue #366): an LM Studio call is counted, AI settings shows the month's totals, and a cloud call
// over the monthly cap asks first and stops when the person says no.
const { test, expect, openApp } = require("./helpers");

test("AI calls are counted, priced and held to the monthly cap", async ({ page }) => {
  await openApp(page);
  await page.route(/localhost:1234/, async route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: '{"ok":true}' } }] })}\n\ndata: [DONE]\n\n` });
  });
  await page.route("**/api/ai/chat", route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ content: '{"ok":true}', provider: "openai", model: "gpt-4o", usage: { in: 2000000, out: 100000 } }) }));

  await page.evaluate(() => { localStorage.removeItem("opencase-ai-usage"); aiSettings.provider = "lmstudio"; });
  await page.evaluate(() => streamFetchJSON({ messages: [{ role: "user", content: "x".repeat(4000) }] }, "Find response: RFA 1"));
  let t = await page.evaluate(() => AiUsage.summary(aiUsageState(), aiUsagePrices()));
  expect(t.calls).toBe(1);
  expect(t.rows[0]).toMatchObject({ feature: "Find response", provider: "lmstudio", estimated: 1, cost: 0 });
  expect(t.rows[0].inTok).toBeGreaterThan(900);

  // A cloud call counts the provider's own tokens and is priced
  await page.evaluate(() => setAiUsageSettings({ prices: "gpt-4o = 2.50 / 10", cap: 5 }));
  await page.evaluate(() => cloudChat({ messages: [{ role: "user", content: "hi" }] }, { title: "Chat" }));
  t = await page.evaluate(() => AiUsage.summary(aiUsageState(), aiUsagePrices()));
  expect(Math.round(t.cost * 100) / 100).toBe(6);

  // Over the $5 cap: asks, and stops when told no
  const call = page.evaluate(() => cloudChat({ messages: [{ role: "user", content: "hi" }] }, { title: "Chat" }).then(() => "sent", e => e.capReached ? "stopped" : e.message));
  const ask = page.getByRole("dialog").filter({ hasText: /spending cap/ });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: /Cancel/ }).click();
  expect(await call).toBe("stopped");

  // AI settings shows the month's totals and the price table
  await page.evaluate(() => { openAiSettings(); });
  const dlg = page.locator("dialog").filter({ has: page.locator("#aiUsage") });
  await dlg.locator("#aiUsage > summary").click();
  await expect(dlg.locator(".ai-usage-total")).toContainText("2 AI calls");
  await expect(dlg.locator(".ai-usage-table")).toContainText("Find response");
  await expect(dlg.locator(".ai-usage-table")).toContainText("$6.00");
  await expect(dlg.locator("#aiPrices")).toHaveValue(/gpt-4o/);
  await expect(dlg.locator("#aiCap")).toHaveValue("5");
});
