// Mock trial (issue #247): a jury stress test with six AI jurors, then a short courtroom run (opening, a witness, an
// objection, an exhibit, closings, the jury). The model is a scripted fake that answers by the requested schema.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const loadPigs = () => {
  caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
  normalizeCaseData(); saveCaseState(); renderAll();
};

async function scriptedModel(page, asked) {
  await fakeModel(page);
  let ballots = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    asked.push({ name, user: body.messages[body.messages.length - 1].content });
    let out;
    if (name === "mock_trial_speech") out = { speech: "Members of the jury, the evidence does not show my client blew anything down." };
    else if (name === "mock_trial_ballot") {
      const n = ballots++;
      // Five find Count 1 proven; one holds out on Count 1 and doubts the wolf was seen.
      const c1 = n % 6 === 5 ? { finding: "not_proven", confidence: 2, reason: "Nobody saw him blow." } : { finding: "proven", confidence: 4, reason: "The photo is clear." };
      out = { votes: [{ claim: "Count 1", ...c1 }, { claim: "Count 2", finding: "proven", confidence: 3, reason: "ok" }, { claim: "Count 3", finding: "proven", confidence: 3, reason: "ok" }, { claim: "Count 4", finding: "not_proven", confidence: 4, reason: "no" }], persuasive: ["Exhibit 2 photo"], weak: n % 6 === 5 ? ["No eyewitness to the blowing"] : [], thoughts: "Thinking it over." };
    } else if (name === "mock_trial_examine") out = { objection: "", ground: "", sustained: false, ruling: "", answer: "I saw the wolf at the straw house that night." };
    else if (name === "mock_trial_ruling") out = { granted: true, ruling: "Sustained. The jury will disregard the answer." };
    else out = { question: "Isn't it true you were never there?", answer: "No.", done: false };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
}

test("jury stress test: six jurors vote, deliberate, and a debrief names what to strengthen", async ({ page }) => {
  const asked = [];
  await scriptedModel(page, asked);
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("stress"));
  const ui = page.locator("#mockTrial");
  await expect(ui).toBeVisible();
  await expect(ui).toContainText(/practice only/i);
  await ui.getByLabel("Number of jurors").selectOption("6");
  await expect(ui.locator(".mt-seat")).toHaveCount(6);
  await ui.locator("#mtOurClosing").fill("The photo shows the wolf at the house. Find for the pigs.");
  await ui.getByRole("button", { name: "Run the stress test" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 30000 });

  // One closing from the other side, 6 first ballots, 6 deliberation ballots; ours was typed, not drafted.
  expect(asked.filter(a => a.name === "mock_trial_speech")).toHaveLength(1);
  expect(asked.filter(a => a.name === "mock_trial_ballot")).toHaveLength(12);
  expect(asked.find(a => a.name === "mock_trial_ballot").user).toContain("The photo shows the wolf at the house.");
  expect(asked.filter(a => a.name === "mock_trial_ballot").slice(-1)[0].user).toContain("DELIBERATION");

  await expect(ui.locator(".mt-verdict").first()).toContainText("Count 1");
  await expect(ui.locator(".mt-verdict").first()).toContainText("5 proven, 1 not");
  await expect(ui.locator(".mt-debrief")).toContainText("No eyewitness to the blowing");
  await expect(ui.locator(".mt-debrief")).toContainText("Exhibit 2 photo");
  await expect(ui.locator(".mt-ballot")).toHaveCount(6);
  const saved = await page.evaluate(() => (caseData.mockTrials || []).length);
  expect(saved).toBe(1);

  await ui.getByRole("tab", { name: "Past runs" }).click();
  await expect(ui).toContainText("Count 1 hung 5–1");
});

test("courtroom: opening, a witness, a sustained objection, an exhibit, closings and the jury", async ({ page }) => {
  const asked = [];
  await scriptedModel(page, asked);
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => { openMockTrial("court"); mockTrialSetSize(6); });
  const ui = page.locator("#mockTrial");

  await ui.locator("#mtSpeech").fill("The evidence will show the wolf destroyed two houses.");
  await ui.getByRole("button", { name: "Give opening" }).click();
  await expect(ui.locator(".mt-line-them")).toContainText("does not show my client", { timeout: 15000 });

  await ui.locator("#mtWitness").selectOption({ label: "Ulric Wolfe (Party)" });
  await ui.locator("#mtWitnessSide").selectOption("ours");
  await ui.getByRole("button", { name: "Call witness" }).click();
  await ui.locator("#mtQuestion").fill("You were at the straw house that night?");
  await ui.getByRole("button", { name: "Ask" }).click();
  await expect(ui.locator(".mt-line-witness").last()).toContainText("I saw the wolf");

  await ui.getByRole("button", { name: "Excuse the witness" }).click();
  await ui.locator("#mtExhibit").selectOption({ index: 0 });
  await ui.getByRole("button", { name: "Offer into evidence" }).click();
  await expect(ui.locator(".mt-line-judge").last()).toContainText("Sustained", { timeout: 15000 });

  await ui.getByRole("button", { name: "Both sides rest: go to closings" }).click();
  await ui.locator("#mtSpeech").fill("Find for the pigs.");
  await ui.getByRole("button", { name: "Give closing" }).click();
  await ui.getByRole("button", { name: "Send it to the jury" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 30000 });
  const ballot = asked.find(a => a.name === "mock_trial_ballot").user;
  expect(ballot).toContain("I saw the wolf");
  expect(ballot).toContain("Find for the pigs.");
});

test("full trial: jury selection, both cases with objections and exhibits, directed verdict, then the verdict", async ({ page }) => {
  const asked = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    const user = body.messages[body.messages.length - 1].content;
    asked.push({ name, user, system: body.messages[0].content });
    let out;
    if (name === "mock_trial_strikes") {
      const pool = [...user.split("VENIRE:")[1].matchAll(/^(\w+): /gm)].map(m => m[1]);
      out = { strikes: [{ juror: pool[0] || "Alex", reason: "Distrusts lawsuits." }] };
    } else if (name === "mock_trial_speech") out = { speech: "Members of the jury, listen to the evidence." };
    else if (name === "mock_trial_examination") out = {
      exchanges: [
        { question: "Where were you that night?", objection: "", sustained: false, ruling: "", answer: "At the straw house." },
        { question: "And you saw him blow it down, didn't you?", objection: "leading", sustained: true, ruling: "Sustained: leading.", answer: "Yes." }
      ],
      offers: [{ exhibit: "Exhibit 1", admitted: true, ruling: "Admitted." }]
    };
    else if (name === "mock_trial_directed") out = { rulings: [{ claim: "Count 3", granted: true, reason: "No evidence of the amount of damages." }] };
    else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 4"].map(c => ({ claim: c, finding: c === "Count 4" ? "not_proven" : "proven", confidence: 4, reason: "ok" })), persuasive: ["Exhibit 1"], weak: [], thoughts: "" };
    else out = {};
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.getByLabel("Number of jurors").selectOption("6");
  await expect(ui.locator(".mt-plan select")).not.toHaveCount(0);
  await ui.locator("#mtFullOpening").fill("The pigs built, the wolf blew, and the photos prove it.");
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 60000 });

  // Every stage ran, in order
  const names = asked.map(a => a.name);
  expect(names.filter(n => n === "mock_trial_strikes")).toHaveLength(2);
  expect(names.indexOf("mock_trial_strikes")).toBe(0);
  const lastExam = names.lastIndexOf("mock_trial_examination");
  const directed = names.indexOf("mock_trial_directed");
  expect(directed).toBeGreaterThan(names.indexOf("mock_trial_examination"));
  expect(directed).toBeLessThan(lastExam);  // the defense case comes after the motion
  expect(names.indexOf("mock_trial_ballot")).toBeGreaterThan(lastExam);
  // Our written opening is used, not drafted; only their opening and both closings are drafted
  expect(names.filter(n => n === "mock_trial_speech")).toHaveLength(3);
  // The dismissed count isn't put to the jury
  const ballot = asked.find(a => a.name === "mock_trial_ballot");
  expect(ballot.user + ballot.system).not.toMatch(/Count 3 \(/);

  const tr = ui.locator(".mt-transcript");
  await expect(tr).toContainText("The pigs built, the wolf blew");
  await expect(tr).toContainText("Distrusts lawsuits.");
  await expect(tr).toContainText("Sustained: leading.");
  await expect(tr).not.toContainText("Sustained. Sustained");
  await expect(tr).toContainText("No evidence of the amount of damages.");
  await expect(ui).toContainText(/Admitted: .*Exhibit 1/);
  await expect(ui.locator(".mt-verdict", { hasText: "Count 3" })).toContainText(/directed verdict/i);
  await expect(ui.locator(".mt-full-stages li.is-done")).toHaveCount(9);
  expect(await page.evaluate(() => caseData.mockTrials.slice(-1)[0].mode)).toBe("full");
});

test("full trial: pause after each stage and continue", async ({ page }) => {
  await scriptedModel(page, []);
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.getByLabel("Pause after each stage").check();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.getByRole("button", { name: /Continue: preliminary instructions/i })).toBeVisible({ timeout: 30000 });
  await expect(ui.locator(".mt-full-stages li.is-done")).toHaveCount(1);
  await ui.getByRole("button", { name: /Continue: preliminary instructions/i }).click();
  await expect(ui.getByRole("button", { name: /Continue: opening statements/i })).toBeVisible({ timeout: 30000 });
  await expect(ui.locator(".mt-transcript")).toContainText("The court calls");
});
