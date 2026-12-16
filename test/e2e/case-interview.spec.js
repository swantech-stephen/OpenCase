// Case interview: tell the story, the interviewer asks follow-up questions, and the suggestions from each answer
// go into the chronology, People, Damages and To collect only when added. The chat agent runs the same interview.
const { test, expect, openApp } = require("./helpers");

const replies = [
  { question: "When exactly did Bob take the car, and where were you?", why: "the date and place", topic: "The car", basedOn: "", finished: false,
    facts: [{ date: "2025-03-03", event: "Bob Ray took my car from my driveway.", quote: "Bob Ray took my car from my driveway", source: "firsthand" }],
    people: [{ name: "Carl Diaz", role: "Witness", how: "Saw Bob take the car" }],
    evidence: [{ what: "Doorbell camera video", whoHas: "Me", forFact: "Bob taking the car" }],
    damages: [{ description: "Rental car while mine was gone", amount: "$300", date: "" }],
    unclear: ["Whether Bob had a key"] },
  { question: "What did Bob say when he took it?", why: "his exact words", topic: "The car", basedOn: "", finished: false,
    facts: [{ date: "2025-03-03", event: "It was about 8 in the morning and I was inside.", quote: "about 8 in the morning", source: "firsthand" }],
    people: [], evidence: [], damages: [], unclear: [] }
];

test("interview builds the case from answers, only what's added goes in, and the agent can run it", async ({ page }) => {
  test.setTimeout(90_000);
  let call = 0;
  const prompts = [];
  await page.route(/localhost:1234/, async route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    prompts.push(route.request().postDataJSON());
    const content = replies[Math.min(call++, replies.length - 1)];
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(content) } }] })}\n\ndata: [DONE]\n\n` });
  });
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); CaseInterview.setLookup(caseData, false); });

  page.evaluate(() => { openCaseInterview(); });
  const dlg = page.locator(".app-dialog", { hasText: "Case interview" });
  await expect(dlg.locator(".ci-turn.is-q").first()).toContainText("Tell me what happened");
  await dlg.locator(".ci-answer").fill("On March 3 Bob Ray took my car from my driveway. Carl Diaz saw it. I had to rent a car for $300. My doorbell camera got it.");
  await dlg.getByRole("button", { name: "Answer", exact: true }).click();
  await expect(dlg.locator(".ci-turn.is-q").last()).toContainText("When exactly did Bob take the car");
  await expect(dlg.locator(".ci-why").last()).toContainText("the date and place");
  await expect(dlg.locator(".ci-answer")).toHaveValue("");

  // The prompt holds the answer and the rules
  const sys = prompts[0].messages[0].content;
  expect(sys).toContain("ONE short, plain question");
  expect(sys).toContain("Never tell the person what claims they have");
  expect(prompts[0].messages[1].content).toContain("PERSON: On March 3 Bob Ray took my car");

  const side = dlg.locator(".ci-side");
  await expect(side).toContainText("Bob Ray took my car from my driveway.");
  await expect(side).toContainText("Carl Diaz");
  await expect(side).toContainText("Doorbell camera video");
  await expect(side).toContainText("$300");
  await expect(side.locator(".ci-unclear")).toContainText("Whether Bob had a key");
  // Nothing is in the case yet
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(0);

  await side.locator(".ci-group", { hasText: "Facts" }).getByRole("button", { name: "Add", exact: true }).click();
  await side.locator(".ci-group", { hasText: "People" }).getByRole("button", { name: "Add", exact: true }).click();
  await side.locator(".ci-group", { hasText: "Evidence to collect" }).getByRole("button", { name: "Add", exact: true }).click();
  await side.locator(".ci-group", { hasText: "Money lost" }).getByRole("button", { name: "Dismiss" }).click();
  await expect(side.locator(".ci-collect")).toContainText("Doorbell camera video");
  await side.locator("[data-collected]").check();
  const after = await page.evaluate(() => ({
    facts: caseData.timeline.map(e => e.event), people: caseData.people.map(p => p.name),
    damages: (caseData.damages && caseData.damages.lines || []).length, collected: caseData.interview.toCollect[0].done }));
  expect(after).toEqual({ facts: ["Bob Ray took my car from my driveway."], people: ["Carl Diaz"], damages: 0, collected: true });
  await expect(side).toContainText("No suggestions waiting.");

  await dlg.getByRole("button", { name: "Close" }).click();

  // The chat agent: read the question, pass on the person's answer, add what it suggested
  const r = await page.evaluate(async () => {
    const ctx = { caseData, inPool: false, claimEdit: () => null, fail: e => ({ error: e }) };
    const tool = AgentTools.get("case_interview");
    const read = await tool.run({ action: "read" }, ctx);
    const ans = await tool.run({ action: "answer", answer: "It was about 8 in the morning and I was inside." }, ctx);
    const add = await tool.run({ action: "add", kind: "fact" }, ctx);
    return { q: read.result.question, next: ans.result.nextQuestion, suggested: ans.result.suggested.length, add: add.result, facts: caseData.timeline.length };
  });
  expect(r).toEqual({ q: "When exactly did Bob take the car, and where were you?", next: "What did Bob say when he took it?", suggested: 1, add: "Added 1 to the case.", facts: 2 });
});

test("interviewer reads the case before asking, and starts from what's in it", async ({ page }) => {
  test.setTimeout(90_000);
  const bodies = [];
  await page.route(/localhost:1234/, async route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const body = route.request().postDataJSON();
    bodies.push(body);
    const turn = bodies.length;
    const msg = turn === 1
      ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "read_case_items", arguments: JSON.stringify({ section: "interrogatories" }) } }] }
      : { role: "assistant", content: null, tool_calls: [{ id: "c2", type: "function", function: { name: "ask_next_question", arguments: JSON.stringify({
          question: "Their response to Interrogatory No. 1 says Wolf was at home all day on April 6. Where did you see him that day?",
          why: "where Wolf was", topic: "April 6", basedOn: "Their response to Interrogatory No. 1", finished: false,
          facts: [], people: [], evidence: [], damages: [], unclear: ["Where Wolf was on April 6"] }) } }] };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: msg }] }) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.timeline = [{ date: "2026-04-06", event: "The straw house fell.", status: "Pending" }];
    caseData.interrogatories = [{ text: "State where you were on April 6, 2026.", response: "At home all day." }];
    saveCaseState();
  });

  page.evaluate(() => { openCaseInterview(); });
  const dlg = page.locator(".app-dialog", { hasText: "Case interview" });
  await expect(dlg.locator("[data-lookup]")).toBeChecked();
  await dlg.locator("[data-focus]").selectOption("their-discovery");
  await dlg.getByRole("button", { name: "Start from what's in the case" }).click();
  await expect(dlg.locator(".ci-turn.is-q").last()).toContainText("Their response to Interrogatory No. 1");
  await expect(dlg.locator(".ci-based")).toContainText("Their response to Interrogatory No. 1");
  await expect(dlg.getByRole("button", { name: "Start from what's in the case" })).toBeHidden();

  // It started with the whole case and the focus, and the look-up returned the response
  const first = bodies[0];
  expect(first.stream).toBe(false);
  expect(first.tools.map(t => t.function.name)).toEqual(expect.arrayContaining(["read_case_items", "read_pages", "ask_next_question"]));
  expect(first.messages[0].content).toContain("Go over this first: the other side's answers and responses to discovery");
  expect(first.messages[1].content).toContain("The straw house fell.");
  expect(first.messages[1].content).toContain("PERSON: (Start from what's already in the case");
  const toolResult = bodies[1].messages.find(m => m.role === "tool");
  expect(toolResult.content).toContain("At home all day.");
  // Nothing went into the case on its own
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);
  expect(await page.evaluate(() => caseData.interview.focus)).toBe("their-discovery");
});
