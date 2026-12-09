// Chat agent (issue #80), against a scripted fake model: one action shows as a step and changes the case
const { test, expect, openApp, readFixture, fakeModel, sse } = require("./helpers");

test("Agent mode re-analyzes an exhibit and shows the step", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => toolResults === 0
    ? sse.toolCalls([["reanalyze_exhibit", { exhibitId: "Exhibit 2", pages: [1] }]])
    : sse.text("Done. Exhibit 2 shows the invoice was paid on May 1.");
  await page.fill("#chatInput", "Re-check exhibit 2");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(model.requests.find(r => !r.response_format).tools.map(t => t.function.name)).toContain("reanalyze_exhibit");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Re-analyzed Exhibit 2 \(page 1\)/]);
  await expect(page.locator("#chatMessages")).toContainText("paid on May 1");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].description)).toMatch(/Acme/);
});

test("Agent mode finds a discovery request the rules missed and adds it in its place", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async () => {
    const data = createEmptyCase();
    data.partyRole = "DEFENDANT";
    data.documents = [{ id: "Discovery 1", tags: ["discovery"], sourceFile: "rogs.pdf", pages: [
      { rawText: "PLAINTIFF'S FIRST INTERROGATORIES TO DEFENDANT\nINTERROGATORY NO. 1: Identify every person who mowed the lawn in April 2026." },
      { rawText: "INTERR0GATORY N0 2 - State every date on which you inspected the irrigation system.\nINTERROGATORY NO. 3: Identify each invoice you dispute and why." }
    ] }];
    data.interrogatories = [
      { id: "a", text: "Identify every person who mowed the lawn in April 2026.", response: "", servedBy: "PLAINTIFF", status: "Pending" },
      { id: "c", text: "Identify each invoice you dispute and why.", response: "", servedBy: "PLAINTIFF", status: "Pending" }
    ];
    await idbKeyval.set(caseStorageKey, { caseData: data });
  });
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  const results = [];
  model.script = (toolResults, body) => {
    const last = body.messages[body.messages.length - 1];
    if (last.role === "tool") results.push(JSON.parse(last.content));
    if (toolResults === 0) return sse.toolCalls([["check_discovery_document", { document: "Discovery 1" }]]);
    if (toolResults === 1) return sse.toolCalls([["read_document", { document: "Discovery 1", fromPage: 2 }]]);
    if (toolResults === 2) return sse.toolCalls([["add_discovery_request", { document: "Discovery 1", kind: "interrogatories", number: 2, text: "State every date on which you inspected the irrigation system." }]]);
    return sse.text("Added Interrogatory 2, which the ingest missed.");
  };
  await page.fill("#chatInput", "Find interrogatories that weren't ingested");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(results[0].gaps.interrogatories).toEqual([{ number: 2, pages: [1, 2] }]);
  expect(results[1].text).toContain("irrigation system");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Added Interrogatory 2 from Discovery 1, page 2/]);
  expect(await page.evaluate(() => caseData.interrogatories.map(i => i.id.length > 1 ? "new" : i.id))).toEqual(["a", "new", "c"]);
});
