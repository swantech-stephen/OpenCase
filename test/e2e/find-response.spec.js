// Find response: the magnifier on a request for admission (chronology) or an interrogatory searches the case's
// documents for that request's response and suggests it, several at once as subagents. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.timeline = [
    { date: "", event: "Admit that you received Invoice #1042 on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF", response: "Dnied (garbled)" }
  ];
  caseData.interrogatories = [{ text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "", status: "Pending" }];
  caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the objection, denied." },
    { rawText: "INTERROGATORY NO. 1: Identify every person who inspected the roof.\nANSWER: John Roofer and Amy Adjuster." }
  ] }];
  normalizeCaseData(); saveCaseState(); renderAll();
  setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
};

test("find response: several searches run at once and an accepted suggestion replaces the old response", async ({ page }) => {
  await fakeModel(page);
  let inFlight = 0, maxInFlight = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const user = body.messages[1].content;
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 800));
    inFlight--;
    const out = /roof leaked/.test(user.split("\n")[1])
      ? { found: true, response: "Defendant objects as vague. Subject to the objection, denied.", status: "Denied", page: "Defendant's Responses, Pg 2", reason: "It follows Request No. 2." }
      : /inspected the roof/.test(user.split("\n")[1])
        ? { found: true, response: "John Roofer and Amy Adjuster.", status: "Answered", page: "Defendant's Responses, Pg 3", reason: "Answer to Interrogatory No. 1." }
        : { found: false, response: "", status: "Pending", page: "", reason: "Not in these pages." };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(setUp);

  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  const rfa1 = page.locator("#timelineList .timeline-item", { hasText: "Invoice #1042" });
  const rog1 = page.locator(".timeline-item", { hasText: "inspected the roof" });
  await rfa2.getByRole("button", { name: "Find response" }).click();
  await rfa1.getByRole("button", { name: "Find response" }).click();
  await rog1.getByRole("button", { name: "Find response" }).click();

  // Two run at once (AI settings: 2 at a time), the third waits its turn
  await expect(page.locator(".find-response.is-running")).toHaveCount(2);
  await expect(page.locator(".find-response.is-waiting")).toHaveCount(1);
  // The Subagents panel shows the same, and lists each search
  await expect(page.locator("#subagentPanel .subagent-summary")).toHaveText("2 running · 1 waiting");
  await page.click("#subagentPanel .subagent-pill");
  await expect(page.locator("#subagentPanel .subagent-list li")).toHaveCount(3);
  await expect(page.locator("#subagentPanel .subagent-list li.is-waiting")).toContainText("Find response · Interrogatory No. 1");

  await expect(rfa2.locator(".find-response.is-found")).toContainText("Subject to the objection, denied.", { timeout: 10_000 });
  await expect(rfa2.locator(".find-response.is-found")).toContainText("Replaces: Dnied (garbled)");
  await expect(rfa1.locator(".find-response.is-none")).toContainText("No response found");
  await expect(rog1.locator(".find-response.is-found")).toContainText("John Roofer", { timeout: 10_000 });
  expect(maxInFlight).toBe(2);

  if (process.env.SHOT) await rfa2.screenshot({ path: process.env.SHOT });
  await rfa2.getByRole("button", { name: "Accept" }).click();
  await rog1.getByRole("button", { name: "Accept" }).click();
  const saved = await page.evaluate(() => [caseData.timeline[1].response, caseData.timeline[1].status, caseData.timeline[1].responseSource, caseData.interrogatories[0].response, caseData.interrogatories[0].status]);
  expect(saved).toEqual(["Defendant objects as vague. Subject to the objection, denied.", "Denied", "Defendant's Responses, Pg 2", "John Roofer and Amy Adjuster.", "Answered"]);
  await expect(page.locator(".find-response.is-found")).toHaveCount(0);
});

test("find response: a search waiting its turn can be stopped from the Subagents panel", async ({ page }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    await new Promise(r => setTimeout(r, 1500));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ found: false, response: "", status: "Pending", page: "", reason: "Not here." }) }]) });
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => setAgentLimits({ ...agentLimits(), parallel: 1 }));
  const rfa1 = page.locator("#timelineList .timeline-item", { hasText: "Invoice #1042" });
  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  await rfa1.getByRole("button", { name: "Find response" }).click();
  await rfa2.getByRole("button", { name: "Find response" }).click();
  await expect(page.locator("#subagentPanel .subagent-summary")).toHaveText("1 running · 1 waiting");
  await page.click("#subagentPanel .subagent-pill");
  await page.locator("#subagentPanel .subagent-list li.is-waiting").getByRole("button", { name: /^Stop/ }).click();
  // The stopped one is forgotten and its button works again; the running one finishes, then the panel goes away
  await expect(rfa2.locator(".find-response")).toHaveCount(0);
  await expect(rfa2.getByRole("button", { name: "Find response" })).toBeEnabled();
  await expect(rfa1.locator(".find-response.is-none")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#subagentPanel")).toHaveCount(0);
});

test("find response: the AI looks through the documents itself (list, skim, read), and its quote must be on a page it read", async ({ page }) => {
  await fakeModel(page);
  const toolsSeen = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    if (!body.tools) return route.fallback();
    const asked = body.messages[1].content;
    const done = body.messages.filter(m => m.role === "tool").length;
    toolsSeen.push(body.tools.map(t => t.function.name));
    const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    const roof = /roof leaked/.test(asked);
    const steps = [
      call("list_documents", {}),
      call("outline_document", { document: "Discovery 1" }),
      call("read_pages", { document: "Discovery 1", pages: [2] }),
      call("give_response", roof
        ? { found: true, response: "Defendant objects as vague. Subject to the objection, denied.", status: "Denied", page: "Discovery 1, Pg 2", reason: "It follows Request No. 2." }
        // A quote that isn't on the page it read is not used
        : { found: true, response: "Defendant admits receiving everything.", status: "Admitted", page: "Discovery 1, Pg 2", reason: "Made up." })
    ];
    await new Promise(r => setTimeout(r, 300));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(steps[Math.min(done, 3)]) });
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => { caseData.documents[0].id = "Discovery 1"; normalizeCaseData(); saveCaseState(); renderAll(); });

  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  const rfa1 = page.locator("#timelineList .timeline-item", { hasText: "Invoice #1042" });
  await rfa2.getByRole("button", { name: "Find response" }).click();
  // Its progress says what it is looking at
  await expect(rfa2.locator(".find-response.is-running")).toContainText(/listing the documents|skimming Discovery 1|reading Discovery 1, Pg 2/);
  await expect(rfa2.locator(".find-response.is-found")).toContainText("Subject to the objection, denied.", { timeout: 10_000 });
  await expect(rfa2.locator(".find-response.is-found")).toContainText("Discovery 1, Pg 2");
  expect(toolsSeen[0]).toEqual(["list_documents", "outline_document", "read_pages", "find_in_documents", "give_response"]);

  await rfa1.getByRole("button", { name: "Find response" }).click();
  await expect(rfa1.locator(".find-response.is-none")).toContainText("isn't word for word on any page it read", { timeout: 10_000 });
});
