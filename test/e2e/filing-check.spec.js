// Case → Check against filings, and the agent's check_filings tool: requests, responses and complaint facts are
// compared with the filed documents word for word; fixes wait for the user. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.timeline = [
    { date: "", event: "Admit that you recieved Invoice #1042 on Mrch 3.", status: "Denied", response: "Admitted.", servedBy: "PLAINTIFF", number: 1 },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", response: "Dnied (garbled)", servedBy: "PLAINTIFF", number: 2 },
    { date: "2026-01-02", event: "I called the office.", status: "Pending", response: "" }
  ];
  caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the\nobjection, denied." }
  ] }];
  normalizeCaseData(); saveCaseState(); renderAll();
  setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
};

// The check's own requests: by the item in the user message. Request 2's made-up wording must be dropped.
const checker = body => {
  const user = body.messages[1].content;
  const one = /Item: Request for admission No\. 1/.test(user);
  return sse.text(JSON.stringify(one
    ? { request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" }
    : { request: { found: true, filed: "Admit that the roof leaked badly in April.", page: "Defendant's Responses, Pg 2" }, response: { found: true, filed: "Defendant objects as vague. Subject to the objection, denied.", page: "Defendant's Responses, Pg 2" }, problem: "The case file calls this request 2; check it wasn't served as request 3." }));
};
async function routeChecker(page, seen) {
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format || body.response_format.json_schema?.name !== "filing_check") return route.fallback();
    seen.push(body);
    await new Promise(r => setTimeout(r, 300));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: checker(body) });
  });
}

test("check against filings: wording, response and status fixes from the filed page, a question, and nothing changed until accepted", async ({ page }) => {
  await fakeModel(page);
  const seen = [];
  await routeChecker(page, seen);
  await openApp(page);
  await page.evaluate(setUp);

  await page.locator("summary", { hasText: "Case" }).click();
  await page.getByRole("button", { name: /Check against filings/ }).click();
  const dlg = page.locator("dialog .filing-check");
  await expect(dlg.locator(".filing-check-progress")).toHaveText("Checked 2 items. 3 fixes and 1 question to review.", { timeout: 15_000 });
  expect(seen.length).toBe(2); // the typed fact isn't a filing, so it isn't checked
  const items = dlg.locator(".filing-check-item");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText("Status");
  await expect(items.nth(0)).toContainText("The response reads as Admitted, but it's marked Denied.");
  await expect(items.nth(1)).toContainText("Admit that you received Invoice #1042 on March 3.");
  await expect(items.nth(2)).toContainText("Defendant objects as vague. Subject to the objection, denied.");
  await expect(items.nth(3)).toContainText("Question");
  await expect(dlg).not.toContainText("badly");
  expect((await page.evaluate(() => caseData.timeline.map(t => [t.event, t.response, t.status])))[1]).toEqual(["Admit that the roof leaked in April.", "Dnied (garbled)", "Pending"]);

  await items.nth(2).getByRole("button", { name: "Accept" }).click();
  await expect(items).toHaveCount(3);
  expect(await page.evaluate(() => [caseData.timeline[1].response, caseData.timeline[1].status, caseData.timeline[1].responseSource])).toEqual(["Defendant objects as vague. Subject to the objection, denied.", "Denied", "Defendant's Responses, Pg 2"]);
  await page.getByRole("button", { name: "Accept all fixes" }).click();
  expect(await page.evaluate(() => [caseData.timeline[0].event, caseData.timeline[0].status, caseData.timeline[0].requestSource])).toEqual(["Admit that you received Invoice #1042 on March 3.", "Admitted", "Defendant's Responses, Pg 1"]);
  expect(await page.evaluate(() => filingCheckFindings.map(f => f.field))).toEqual(["check"]);
});

test("the agent runs check_filings, passes on the question, and leaves the fixes for the user", async ({ page }) => {
  const model = await fakeModel(page);
  const seen = [];
  await routeChecker(page, seen);
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let toolResult = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["check_filings", {}]]);
    toolResult = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Three things don't match the filings. Was the roof leak request served as number 2 or 3?");
  };
  await page.fill("#chatInput", "Check everything against the filings");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(toolResult.checked).toBe(2);
  expect(toolResult.fixes.map(f => [f.field, f.applied])).toEqual([["status", false], ["text", false], ["response", false]]);
  expect(toolResult.questions).toEqual([{ item: "Request for admission No. 2", question: "The case file calls this request 2; check it wasn't served as request 3." }]);
  await expect(page.locator("#chatMessages .chat-step")).toContainText([/Checked 2 items against the filings: 3 fixes, 1 question/]);
  expect(await page.evaluate(() => caseData.timeline[0].status)).toBe("Denied");

  // The step's Review button opens what the agent found, without checking again
  const before = seen.length;
  await page.locator("#chatMessages .chat-step").getByRole("button", { name: "Review" }).click();
  const dlg = page.locator("dialog .filing-check");
  await expect(dlg.locator(".filing-check-item")).toHaveCount(4);
  await dlg.locator(".filing-check-item").nth(0).getByRole("button", { name: "Accept" }).click();
  expect(await page.evaluate(() => caseData.timeline[0].status)).toBe("Admitted");
  await expect(dlg.locator(".filing-check-item")).toHaveCount(3);
  await page.getByRole("button", { name: "Done" }).click();
  // So does Case → Check against filings while findings still wait; Check again runs a new check
  await page.locator("summary", { hasText: "Case" }).click();
  await page.getByRole("button", { name: /Check against filings/ }).click();
  await expect(dlg.locator(".filing-check-item")).toHaveCount(3);
  expect(seen.length).toBe(before);
  await page.locator("dialog[open]").getByRole("button", { name: "Check again" }).click();
  await expect(page.locator("dialog .filing-check .filing-check-progress")).toContainText("Checked 2 items", { timeout: 15_000 });
  expect(seen.length).toBe(before + 2);
});

test("check against filings from two subagents at once: the second waits for the first, and neither loses the other's findings", async ({ page }) => {
  await fakeModel(page);
  const seen = [];
  await routeChecker(page, seen);
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => { caseData.interrogatories = [{ text: "State yur name.", response: "", servedBy: "PLAINTIFF", number: 1 }, { text: "State yur name.", response: "", servedBy: "PLAINTIFF", number: 2 }]; saveCaseState(); });
  const [a, b] = await page.evaluate(() => Promise.all([runFilingCheck({ kinds: ["admissions"] }), runFilingCheck({ kinds: ["interrogatories"] })])
    .then(rs => rs.map(r => r.findings.map(f => f.kind))));
  expect(a.length).toBeGreaterThan(0);
  expect(a.every(k => k === "admissions")).toBe(true);
  expect(b.every(k => k === "interrogatories")).toBe(true);
  const kinds = await page.evaluate(() => [...new Set(filingCheckFindings.map(f => f.kind))].sort());
  expect(kinds).toContain("admissions");
});

test("check against filings: each subagent looks through the filings itself (list, skim, read) and its quotes are checked against the pages it read", async ({ page }) => {
  await fakeModel(page);
  const toolsSeen = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.tools) return route.fallback();
    toolsSeen.push(body.tools.map(t => t.function.name));
    const one = /Item: Request for admission No\. 1/.test(body.messages[1].content);
    const done = body.messages.filter(m => m.role === "tool").length;
    const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    const steps = [
      call("list_documents", {}),
      call("outline_document", { document: "Defendant's Responses" }),
      call("read_pages", { document: "Defendant's Responses", pages: [one ? 1 : 2] }),
      call("report_check", one
        ? { request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" }
        // Quotes from a page it never read are dropped
        : { request: { found: false, filed: "", page: "" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" })
    ];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(steps[Math.min(done, 3)]) });
  });
  await openApp(page);
  await page.evaluate(setUp);

  await page.locator("summary", { hasText: "Case" }).click();
  await page.getByRole("button", { name: /Check against filings/ }).click();
  const dlg = page.locator("dialog .filing-check");
  await expect(dlg.locator(".filing-check-progress")).toHaveText(/^Checked 2 items\./, { timeout: 15_000 });
  expect(toolsSeen[0]).toEqual(["list_documents", "outline_document", "read_pages", "find_in_documents", "report_check"]);
  // Item 1: the wording fix and the status rule; item 2: nothing, since its quote was from a page it didn't read
  await expect(dlg).toContainText("Admit that you received Invoice #1042 on March 3.");
  await expect(dlg.locator(".filing-check-item", { hasText: "Admit that the roof leaked" })).toHaveCount(0);
});
