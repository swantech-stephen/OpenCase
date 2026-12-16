// Chronology kinds: dump an account in as Testimony, split it into atomic facts (suggested with the words each
// comes from), add them after it tagged Atomic; the agent does the same; testimony stays out of the requests
// for admission.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const STORY = 'On March 3, 2025 Bob Ray came to my house and took my car from the driveway. He said "it is mine now". I felt robbed.\n\nTwo days later I paid $300 for a rental car.';
const FACTS = { gaps: [], facts: [
  { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025.", quote: "took my car from the driveway" },
  { date: "2025-03-03", fact: 'Bob Ray said "it is mine now" on March 3, 2025.', quote: 'He said "it is mine now"' },
  { date: "", fact: "Bob Ray robbed Ann Lee.", quote: "Bob Ray is a thief" },
  { date: "2025-03-05", fact: "Ann Lee paid $300 for a rental car on March 5, 2025.", quote: "I paid $300 for a rental car" }
] };

async function start(page) {
  const model = await fakeModel(page);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format || body.response_format.json_schema.name !== "atomic_facts") return route.fallback();
    asked.push(body);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(FACTS)) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo = { ...JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data.caseInfo)), plaintiff: "Ann Lee", defendant: "Bob Ray" };
    caseData.timeline = [{ date: "2025-01-01", event: "Ann Lee bought the car.", status: "Pending", servedBy: "PLAINTIFF" }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
    setWorkspaceTab && setWorkspaceTab("chronology");
  });
  return { model, asked };
}

test("testimony is dumped in, split into atomic facts, and the added ones are tagged Atomic", async ({ page }) => {
  const { asked } = await start(page);
  const list = page.locator("#timelineList");
  await list.locator("#new-tl-kind").selectOption("testimony");
  await expect(list.locator("#new-tl-testimony")).toBeVisible();
  await expect(list.locator("#new-tl-event")).toBeHidden();
  await list.locator("#new-tl-testimony").fill(STORY);
  await list.getByRole("button", { name: "Add event" }).click();

  const entry = list.locator(".timeline-item", { hasText: "I felt robbed" });
  await expect(entry.locator(".fact-kind-testimony")).toHaveText("Testimony");
  await entry.getByRole("button", { name: "Split into atomic facts" }).click();
  await expect(entry.locator(".atom-sugg")).toHaveCount(3);   // the one whose quote isn't in the account is dropped
  await expect(entry.locator(".atom-sugg").first()).toContainText("took my car from the driveway");
  await expect(entry).not.toContainText("robbed Ann Lee");
  // The request named the speaker and the rule
  expect(asked[0].messages[0].content).toContain('"I", "me" and "my" mean Plaintiff. Write "Plaintiff", never the name Ann Lee');
  expect(asked[0].messages[1].content).toContain("Ann Lee bought the car.");
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(2);

  await entry.locator(".atom-sugg").nth(1).getByRole("button", { name: "Dismiss this suggestion" }).click();
  await entry.getByRole("button", { name: "Add all 2" }).click();
  expect(await page.evaluate(() => caseData.timeline.map(t => [t.kind || "", t.event.slice(0, 24)]))).toEqual([
    ["", "Ann Lee bought the car."], ["testimony", "On March 3, 2025 Bob Ray"], ["atomic", "Defendant took Plaintiff"], ["atomic", "Plaintiff paid $300 for "]
  ]);
  await expect(list.locator(".fact-kind-atomic")).toHaveCount(2);
  await expect(list.locator(".timeline-item", { hasText: "I felt robbed" })).toContainText("2 atomic facts added from this.");

  // The kind filter, and it survives a reload
  await list.getByRole("button", { name: /^Atomic \(2\)/ }).click();
  await expect(list.locator(".timeline-item")).toHaveCount(2);
  await list.getByRole("button", { name: /^Testimony \(1\)/ }).click();
  await expect(list.locator(".timeline-item")).toHaveCount(1);
  await list.getByRole("button", { name: /^All kinds/ }).click();

  // Testimony is the source, not a request: it isn't in our requests for admission
  await page.evaluate(() => { generateRequestForAdmissions(); });
  await expect(page.locator("#pleadingPaper")).toContainText("Defendant took Plaintiff's car");
  const rfa = await page.evaluate(() => document.getElementById("pleadingPaper").innerText);
  expect(rfa).toContain("Defendant took Plaintiff's car");
  expect(rfa).not.toContain("I felt robbed");
});

test("a small model's reply with no quotes and N/A dates still suggests the facts, as Plaintiff and Defendant", async ({ page }) => {
  await start(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, route => route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ facts: [
    { date: "N/A", fact: "Ann Lee entered the house.", quote: "" },
    { date: "N/A", fact: "Bob Ray took Ann Lee's car from the driveway.", quote: "" },
    { date: "N/A", fact: "Bob Ray owns a boat.", quote: "" }
  ], gaps: [] })) }));
  await page.evaluate(() => { caseData.timeline.push({ date: "", event: "I entered the house. Bob Ray came to my house and took my car from the driveway.", kind: "testimony", status: "Pending", servedBy: "PLAINTIFF" }); normalizeCaseData(); renderAll(); });
  const entry = page.locator("#timelineList .timeline-item", { hasText: "I entered the house" });
  await entry.getByRole("button", { name: "Split into atomic facts" }).click();
  await expect(entry.locator(".atom-sugg")).toHaveCount(2);   // the boat isn't in the account
  await expect(entry.locator(".atom-sugg").nth(0)).toContainText("Plaintiff entered the house.");
  await expect(entry.locator(".atom-sugg").nth(0)).toContainText("From: “I entered the house.”");
  await expect(entry.locator(".atom-sugg").nth(1)).toContainText("Defendant took Plaintiff's car from the driveway.");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test("a compound or vague draft goes back for review, and the tightened facts and the gaps are shown", async ({ page }) => {
  const model = await fakeModel(page);
  const asked = [];
  const DRAFT = { facts: [{ date: "2025-03-03", fact: "Bob Ray came to the house and he took the car.", quote: "came to my house and took my car from the driveway" }], gaps: ["What time of day on March 3?"] };
  const FINAL = { facts: [
    { date: "2025-03-03", fact: "Bob Ray came to Ann Lee's house on March 3, 2025.", quote: "Bob Ray came to my house" },
    { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from the driveway of Ann Lee's house on March 3, 2025.", quote: "took my car from the driveway" },
    { date: "", fact: "Bob Ray probably kept the car.", quote: "took my car" }
  ], gaps: ["Who else saw Bob Ray take the car?"] };
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!body.response_format || body.response_format.json_schema.name !== "atomic_facts") return route.fallback();
    asked.push(body);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(asked.length === 1 ? DRAFT : FINAL)) });
  });
  await openApp(page);
  await page.evaluate(story => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "ANN LEE"; caseData.caseInfo.defendant = "BOB RAY";
    caseData.timeline = [{ date: "", event: story, status: "Pending", servedBy: "PLAINTIFF", kind: "testimony" }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
    setWorkspaceTab("chronology");
  }, STORY);
  const entry = page.locator("#timelineList .timeline-item", { hasText: "I felt robbed" });
  await entry.getByRole("button", { name: "Split into atomic facts" }).click();
  await expect(entry.locator(".atom-sugg")).toHaveCount(3);
  expect(asked).toHaveLength(2);
  // The review was told what was wrong with the draft, and the caption's capitals read as names
  expect(asked[1].messages[0].content).toContain("senior lawyer reviewing");
  expect(asked[1].messages[1].content).toMatch(/PROBLEMS: .*pronoun.*states two things/);
  expect(asked[0].messages[0].content).toContain('"I", "me" and "my" mean Plaintiff. Write "Plaintiff", never the name Ann Lee');
  await expect(entry.locator(".atom-sugg").nth(0)).toContainText("Defendant came to Plaintiff's house on March 3, 2025.");
  await expect(entry.locator(".atom-sugg").nth(1)).toContainText("Defendant took Plaintiff's car from the driveway");
  await expect(entry.locator(".atom-sugg").nth(0).locator(".atom-note")).toHaveCount(0);
  // What the review still left vague is marked, for the person to judge
  await expect(entry.locator(".atom-sugg").nth(2).locator(".atom-note")).toContainText("guesses or hedges");
  await expect(entry.locator(".atom-gaps")).toContainText("What time of day on March 3?");
  await expect(entry.locator(".atom-gaps")).toContainText("Who else saw Bob Ray take the car?");
});

test("the agent splits testimony with atomize_testimony; the facts wait unless told to add them", async ({ page }) => {
  const { model } = await start(page);
  await page.evaluate(story => {
    caseData.timeline.push({ date: "", event: story, status: "Pending", servedBy: "PLAINTIFF", kind: "testimony" });
    normalizeCaseData(); saveCaseState(); renderAll();
  }, STORY);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let result = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["atomize_testimony", { all: true }]]);
    result = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Three atomic facts are waiting under your testimony.");
  };
  await page.fill("#chatInput", "Turn my testimony into atomic admissions");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(model.requests[0].tools.map(t => t.function.name)).toContain("atomize_testimony");
  expect(model.requests[0].messages[0].content).toContain("[Testimony, to split into atomic facts]");
  expect(result.results[0]).toMatchObject({ fact: 2, suggested: 3 });
  await expect(page.locator("#chatMessages .chat-step")).toContainText([/Split 1 testimony entry into 3 atomic facts, shown under it for review/]);
  await expect(page.locator("#timelineList .atom-sugg")).toHaveCount(3);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(2);
});
