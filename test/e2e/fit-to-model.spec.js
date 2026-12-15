// Every AI request fits the loaded model: a JSON request (any feature) and a document search are cut to the
// context LM Studio reports, and sent shorter once if the model still refuses one as too big.
const { test, expect, openApp, fakeModel } = require("./helpers");

const smallModel = page => page.route(/localhost:1234\/api\/v0\/models/, route => route.fulfill({ status: 200, contentType: "application/json",
  body: JSON.stringify({ data: [{ id: "google/gemma-4-12b-qat", state: "loaded", loaded_context_length: 8192, max_context_length: 131072 }] }) }));

test("a JSON request bigger than the model's context is cut to fit, keeping its start and end", async ({ page }) => {
  const model = await fakeModel(page);
  await smallModel(page);
  await openApp(page);
  const reply = await page.evaluate(async () => {
    const huge = "START MARK. " + "The landlord never fixed the roof. ".repeat(6000) + " END MARK";
    return streamFetchJSON({ messages: [{ role: "system", content: "Answer in JSON." }, { role: "user", content: huge }],
      response_format: { type: "json_schema", json_schema: { name: "x", schema: { type: "object" } } } }, "Test request");
  });
  expect(reply.description).toContain("Invoice from Acme");
  const sent = model.requests[model.requests.length - 1];
  const size = JSON.stringify(sent.messages).length;
  const budget = await page.evaluate(() => AgentContext.budget(8192));
  expect(size).toBeLessThanOrEqual(budget + 200);
  expect(sent.messages[1].content).toContain("START MARK");
  expect(sent.messages[1].content).toContain("END MARK");
  expect(sent.messages[1].content).toContain("left out to fit");
  expect(sent.messages[0].content).toBe("Answer in JSON.");
});

test("a request that already fits is sent as it is", async ({ page }) => {
  const model = await fakeModel(page);
  await smallModel(page);
  await openApp(page);
  await page.evaluate(() => streamFetchJSON({ messages: [{ role: "user", content: "short" }], response_format: { type: "json_schema", json_schema: { name: "x", schema: { type: "object" } } } }, "Test"));
  expect(model.requests[model.requests.length - 1].messages[0].content).toBe("short");
});

test("when the model refuses a document search as too big, it is sent once more at half the size", async ({ page }) => {
  const sizes = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const size = JSON.stringify(body.messages).length;
    sizes.push(size);
    if (size > 12000) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Trying to keep the first 6000 tokens when context the overflows. However, the model is loaded with context length of only 4096 tokens." }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "Found it." } }] }) });
  });
  await smallModel(page);
  await openApp(page);
  const reply = await page.evaluate(async () => {
    const msgs = [{ role: "system", content: "Search the documents." }, { role: "user", content: "Where is the lease?" }];
    for (let i = 0; i < 6; i++) {
      msgs.push({ role: "assistant", content: "", tool_calls: [{ id: `c${i}`, type: "function", function: { name: "read_pages", arguments: "{}" } }] });
      msgs.push({ role: "tool", tool_call_id: `c${i}`, name: "read_pages", content: `PAGE ${i} ` + "Rent was paid late again. ".repeat(160) });
    }
    return aiToolCall(msgs, [{ type: "function", function: { name: "read_pages", parameters: { type: "object" } } }]);
  });
  expect(reply.content).toBe("Found it.");
  expect(sizes.length).toBe(2);
  expect(sizes[1]).toBeLessThan(sizes[0] * 0.7);
  expect(sizes[1]).toBeLessThanOrEqual(12000);
});
