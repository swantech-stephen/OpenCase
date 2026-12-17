// Mock trial (issue #247): the full trial, run by the AI or argued by you, and past runs.
// The model is a scripted fake that answers by the requested schema.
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
        { question: "And you saw him blow it down, didn't you?", objection: "leading", sustained: true, ruling: "Sustained: leading.", answer: "Yes." },
        { question: "What did your neighbor tell you?", objection: "Objection", sustained: true, ruling: "Sustained. That's hearsay.", answer: "He said..." }
      ],
      offers: [{ exhibit: "Exhibit 1", pages: [], admitted: true, ruling: "Admitted." },
        { exhibit: "Exhibit 2", pages: [2, 3], admitted: true, ruling: "The witness sent and received those messages." },
        { exhibit: "Exhibit 2", pages: [4], admitted: false, ruling: "Hearsay within hearsay." }]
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
  await page.evaluate(() => { CaseDocs.exhibits(caseData)[1].pages = [1, 2, 3, 4, 5].map(n => ({ rawText: `Text message ${n}: see you at the brick house` })); });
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
  // A bare "Objection" from the model is named from the ruling, never "Objection: Objection."
  await expect(tr).toContainText("Objection: Hearsay.");
  await expect(tr).not.toContainText("Objection: Objection");
  // Exhibit 2 came in page by page, and the lawyers saw each page's opening words
  await expect(tr).toContainText("Exhibit 2, pages 2–3, is admitted.");
  await expect(tr).toContainText("Exhibit 2, page 4, is not admitted.");
  await expect(ui).toContainText(/Admitted: .*Exhibit 2 \(pages 2–3\)/);
  expect(asked.find(a => a.name === "mock_trial_examination").user).toMatch(/p3: Text message 3/);
  expect(ballot.user).toMatch(/only pages 2–3 admitted/);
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
  await page.evaluate(() => openMockTrial("stress"));   // an old link to a removed tab opens the full trial
  const ui = page.locator("#mockTrial");
  await expect(ui.getByRole("tab")).toHaveText(["Full trial", "Past runs"]);
  await expect(ui.getByRole("tab", { name: "Full trial" })).toHaveAttribute("aria-selected", "true");
  await ui.getByLabel("Pause after each stage").check();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.getByRole("button", { name: /Continue: preliminary instructions/i })).toBeVisible({ timeout: 30000 });
  await expect(ui.locator(".mt-full-stages li.is-done")).toHaveCount(1);
  await ui.getByRole("button", { name: /Continue: preliminary instructions/i }).click();
  await expect(ui.getByRole("button", { name: /Continue: opening statements/i })).toBeVisible({ timeout: 30000 });
  await expect(ui.locator(".mt-transcript")).toContainText("The court calls");
});

test("full trial, you argue your side: strikes, opening, questions, an exhibit, an objection, closing, verdict", async ({ page }) => {
  const asked = [];
  let theirQuestions = 0;
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    asked.push(name);
    let out;
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "The defense will show the wolf was never there." };
    else if (name === "mock_trial_examine") out = { objection: true, ground: "Leading", sustained: false, ruling: "Overruled. It's a fair question.", answer: "I saw the wolf huff and puff." };
    else if (name === "mock_trial_ruling") out = { granted: true, ruling: "Sustained. The jury will disregard the answer." };
    else if (name === "mock_trial_question") out = theirQuestions++ === 0 ? { question: "Isn't it true you were asleep?", answer: "No.", done: false } : { question: "", answer: "", done: true };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    else out = {};
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.getByLabel("Number of jurors").selectOption("6");
  // One witness a side keeps the test short
  for (const name of ["Percival Porcino", "Pip Porcino"]) await ui.getByLabel(`Who calls ${name}`).selectOption("");
  await ui.getByRole("radio", { name: /You: practice being the attorney/ }).check();
  await ui.getByRole("button", { name: "Start the trial" }).click();

  // Jury selection: strike one juror
  const turn = ui.locator(".mt-turn");
  await expect(turn).toContainText("Your turn: jury selection");
  const first = ui.locator("input[name=mtStrike]").first();
  const struckId = await first.getAttribute("value");
  await first.check();
  await ui.locator(`#mtStrikeWhy-${struckId}`).fill("Sued a neighbor once and lost.");
  await ui.getByRole("button", { name: "Make my strikes" }).click();

  // Opening: ours first (the pigs are the plaintiff)
  await expect(turn).toContainText("Your turn: opening statement");
  await ui.locator("#mtYouSpeech").fill("The pigs built three houses. The wolf blew down two.");
  await ui.getByRole("button", { name: "Give opening" }).click();

  // Direct of our witness: a question, an exhibit, then pass
  await expect(turn).toContainText("Your turn: direct-examination of Penelope Porcino");
  await ui.locator("#mtYouQuestion").fill("What did you see that night?");
  await ui.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(ui.locator(".mt-transcript")).toContainText("I saw the wolf huff and puff.");
  await ui.getByRole("button", { name: "Offer into evidence" }).click();
  await expect(ui.locator(".mt-transcript")).toContainText("is admitted");
  await ui.getByRole("button", { name: "Pass the witness" }).click();

  // Their cross: one question, which we object to, then they finish
  await expect(turn).toContainText("cross-examination of Penelope Porcino");
  await ui.getByRole("button", { name: "Next question" }).click();
  await expect(ui.locator(".mt-transcript")).toContainText("Isn't it true you were asleep?");
  await ui.getByRole("button", { name: "Object", exact: true }).click();
  await expect(ui.locator(".mt-transcript .is-stricken")).toHaveCount(1);
  await ui.getByRole("button", { name: "Next question" }).click();

  // The defense case: their direct of the wolf (they finish at once), then our cross
  await expect(turn).toContainText("direct-examination of Ulric Wolfe");
  await ui.getByRole("button", { name: "Next question" }).click();
  await expect(turn).toContainText("Your turn: cross-examination of Ulric Wolfe");
  await ui.getByRole("button", { name: "Nothing further" }).click();

  // Closing, then the jury
  await expect(turn).toContainText("Your turn: closing argument");
  await ui.locator("#mtYouSpeech").fill("Exhibit 1 shows it. Find for the pigs.");
  await ui.getByRole("button", { name: "Give closing" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 30000 });

  const tr = ui.locator(".mt-transcript");
  await expect(tr).toContainText("Sued a neighbor once and lost.");
  await expect(tr).toContainText("The pigs built three houses.");
  await expect(tr).toContainText("Find for the pigs.");
  // The AI argued only the other side: one opening and one closing
  expect(asked.filter(n => n === "mock_trial_speech")).toHaveLength(2);
  expect(asked.filter(n => n === "mock_trial_strikes")).toHaveLength(1);
  expect(asked).not.toContain("mock_trial_examination");
  // The struck juror isn't on the jury
  const seated = await page.evaluate(() => mockTrialUI.trial.panel.map(j => j.name));
  const struck = await page.evaluate(() => mockTrialUI.trial.full.struck.map(s => s.name));
  expect(struck).toHaveLength(1);
  expect(seated).not.toContain(struck[0]);
});

test("full trial, thorough: each examination runs in rounds until the lawyer is done, with redirect, and the AI calls are counted", async ({ page }) => {
  const asked = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    const system = body.messages[0].content, user = body.messages[body.messages.length - 1].content;
    asked.push({ name, user, system });
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") {
      const round = (system.match(/This is round (\d+)/) || [0, "1"])[1];
      const stage = (system.match(/conducts the (\w+)/) || [0, "?"])[1];
      // Direct takes three rounds; the rest are done in one, and recross has nothing to ask
      out = stage === "recross" ? { exchanges: [], offers: [], done: true, remaining: [] } : {
        exchanges: [{ question: `${stage} question, round ${round}?`, objection: "", sustained: false, ruling: "", answer: `Answer ${round}.` }],
        offers: [], done: stage !== "direct" || round === "3", remaining: round === "3" ? [] : ["the March texts"]
      };
    } else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await expect(ui.locator("#mtFullThorough")).toBeChecked();
  await expect(ui).toContainText(/At least \d+ AI calls; as many more as the examinations need/);
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 60000 });

  const tr = ui.locator(".mt-transcript");
  await expect(tr).toContainText("direct question, round 3?");
  await expect(tr).toContainText("Any redirect?");
  await expect(tr).toContainText("redirect question, round 1?");
  await expect(tr).toContainText("Nothing further, Your Honor.");   // recross had nothing
  // Round 2 saw round 1's testimony and the full case file
  const r2 = asked.find(a => a.name === "mock_trial_examination" && /This is round 2/.test(a.system));
  expect(r2.user).toContain("THIS WITNESS'S TESTIMONY SO FAR:");
  expect(r2.user).toContain("direct question, round 1?");
  expect(asked.filter(a => a.name === "mock_trial_examination" && /This is round 4/.test(a.system))).toHaveLength(0);
  const total = asked.length;
  await expect(ui.locator(".mt-calls-total")).toHaveText(`${total} AI calls in this trial.`);
});

test("full trial, quick: one call per examination and no redirect", async ({ page }) => {
  const asked = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    asked.push({ name, system: body.messages[0].content });
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") out = { exchanges: [{ question: "Q?", objection: "", sustained: false, ruling: "", answer: "A." }], offers: [], done: false, remaining: ["more"] };
    else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.locator("#mtFullThorough").uncheck();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 60000 });
  const witnesses = await page.evaluate(() => mockTrialUI.trial.full.plan.length);
  expect(asked.filter(a => a.name === "mock_trial_examination")).toHaveLength(witnesses * 2);
  await expect(ui.locator(".mt-transcript")).not.toContainText("Any redirect?");
});

test("full trial, pro se: our side is argued by our party in plain words, theirs by a named lawyer", async ({ page }) => {
  const asked = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    asked.push({ name, system: body.messages[0].content });
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") out = { exchanges: [{ question: "Q?", objection: "", sustained: false, ruling: "", answer: "A." }], offers: [], done: true, remaining: [] };
    else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  const { party, theirs } = await page.evaluate(() => {
    const t = mockTrialUI.trial, us = MockTrial.ourSide(caseData);
    return { party: MockTrial.partyName(caseData, us), theirs: MockTrial.advocate(caseData, t, MockTrial.otherSide(us)).name };
  });
  await expect(ui.locator("#mtFullProSe")).not.toBeChecked();
  await ui.locator("#mtFullProSe").check();
  await ui.locator("#mtFullThorough").uncheck();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 60000 });
  await expect(ui.locator(".mt-transcript")).toContainText(`${party} (pro se)`);
  await expect(ui.locator(".mt-transcript")).toContainText(`${theirs}, counsel for the`);
  const ourSpeech = asked.find(a => a.name === "mock_trial_speech" && a.system.includes("represents themselves (pro se)"));
  expect(ourSpeech, "our opening is written as the party, pro se").toBeTruthy();
  expect(asked.filter(a => a.name === "mock_trial_examination").every(a => a.system.includes(`${party} represents themselves (pro se)`))).toBe(true);
});

test("full trial: jurors look things up in the jury room, and one whose full reply is cut off votes a few counts at a time", async ({ page }) => {
  const looked = [];
  let plainBallots = 0, partBallots = 0;
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    // The jury room: tools for the testimony and the admitted exhibits only, never the case file
    if (body.tools && body.tools.some(t => t.function.name === "cast_vote")) {
      const names = body.tools.map(t => t.function.name);
      expect(names).not.toContain("list_documents");
      const juror = /You are (\w+),/.exec(body.messages[0].content)[1];
      const done = body.messages.filter(m => m.role === "tool").length;
      const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
      // The first juror can't use tools: an empty reply twice, so they vote without
      if (looked.length === 0 && !looked.first) looked.first = juror;
      if (juror === looked.first) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "" } }] }) });
      if (!done) { looked.push(juror); return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(call("search_testimony", { query: "straw house" })) }); }
      const result = JSON.parse(body.messages.find(m => m.role === "tool").content);
      expect(result.lines.join(" ")).toMatch(/straw house/);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(call("cast_vote", { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "The testimony read back." })), persuasive: [], weak: [], thoughts: "" })) });
    }
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") out = { exchanges: [{ question: "Where were you?", objection: "", sustained: false, ruling: "", answer: "At the straw house." }], offers: [], done: true, remaining: [] };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    else if (name === "mock_trial_ballot") {
      const only = /Vote on these claims \(([^)]*)\)/.exec(body.messages[0].content);
      if (!only) {
        // The whole ballot at once runs out of room: the reply stops mid-JSON
        plainBallots++;
        return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: '{"votes": [{"claim": "Count 1", "finding": "pro' }]) });
      }
      partBallots++;
      out = { votes: only[1].split(", ").map(c => ({ claim: c, finding: "not_proven", confidence: 3, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    }
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.locator("#mtFullThorough").uncheck();
  await expect(ui.locator("#mtFullJuryLookups")).toBeChecked();
  await ui.locator("#mtFullJuryByCount").uncheck();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 90000 });
  expect(looked.length).toBeGreaterThan(0);
  expect(plainBallots).toBeGreaterThan(0);
  expect(partBallots).toBeGreaterThan(1);
  // Every juror voted on every count: none is left with "No vote"
  await expect(ui.locator(".mt-seat", { hasText: "No vote" })).toHaveCount(0);
  const ballots = await page.evaluate(() => mockTrialUI.trial.ballots.map(b => b.first && b.first.votes.every(v => v.finding)));
  expect(ballots.every(Boolean)).toBe(true);
});

test("full trial, thorough, on a small model: every request fits the context LM Studio reports", async ({ page }) => {
  const sizes = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/api\/v0\/models/, route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [{ id: "google/gemma-4-12b-qat", state: "loaded", loaded_context_length: 8192, max_context_length: 131072 }] }) }));
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    sizes.push(body.messages.reduce((n, m) => n + String(m.content || "").length, 0));
    if (body.tools) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "" } }] }) });
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") out = { exchanges: [{ question: "Q?", objection: "", sustained: false, ruling: "", answer: "A." }], offers: [], done: true, remaining: [] };
    else if (name === "mock_trial_question") out = { question: "Q?", answer: "A.", done: true };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    else if (name === "mock_trial_ballot") out = { votes: ["Count 1", "Count 2", "Count 3", "Count 4"].map(c => ({ claim: c, finding: "proven", confidence: 4, reason: "ok" })), persuasive: [], weak: [], thoughts: "" };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  // A big case file: thousands of facts
  await page.evaluate(() => { for (let i = 0; i < 3000; i++) caseData.timeline.push({ date: "2024-01-01", event: `The wolf circled the straw house, visit number ${i}, and was seen by a neighbor.` }); saveCaseState(); });
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await expect(ui.locator("#mtFullThorough")).toBeChecked();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 120000 });
  // 8192 tokens, less room for the reply, at about 3.5 characters a token
  const budget = await page.evaluate(() => AgentContext.budget(8192));
  expect(sizes.length).toBeGreaterThan(5);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(budget);
});

test("full trial: jurors decide count by count, so the verdicts can split", async ({ page }) => {
  const asked = [];
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    if (body.tools) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "" } }] }) });
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    let out = {};
    if (name === "mock_trial_strikes") out = { strikes: [] };
    else if (name === "mock_trial_speech") out = { speech: "Members of the jury." };
    else if (name === "mock_trial_examination") out = { exchanges: [{ question: "Where were you?", objection: "", sustained: false, ruling: "", answer: "At the straw house." }], offers: [], done: true, remaining: [] };
    else if (name === "mock_trial_directed") out = { rulings: [] };
    else if (name === "mock_trial_ballot") {
      const only = /Vote on these claims \(([^)]*)\)/.exec(body.messages[0].content);
      asked.push(only ? only[1] : "all");
      // Count 1 has an element the juror finds unmet; the others are proven
      const claim = only ? only[1] : "Count 1";
      const unmet = claim === "Count 1";
      out = { votes: [{ claim, elements: [{ element: "first element", met: true }, { element: "second element", met: !unmet }], finding: "proven", confidence: 4, reason: "Weighed on its own." }], persuasive: [], weak: [], thoughts: "" };
    }
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(out) }]) });
  });
  await openApp(page);
  await page.evaluate(loadPigs);
  await page.evaluate(() => openMockTrial("full"));
  const ui = page.locator("#mockTrial");
  await ui.getByRole("tab", { name: "Full trial" }).click();
  await ui.locator("#mtFullThorough").uncheck();
  await expect(ui.locator("#mtFullJuryByCount")).toBeChecked();
  await ui.getByRole("button", { name: "Start the trial" }).click();
  await expect(ui.locator(".mt-results")).toBeVisible({ timeout: 90000 });
  // Every ballot request asked about one count
  expect(asked.length).toBeGreaterThan(3);
  expect(asked.every(a => /^Count \d+$/.test(a))).toBe(true);
  const verdicts = await page.evaluate(() => mockTrialUI.trial.verdicts.filter(v => !v.directed).map(v => [v.claim, v.result]));
  expect(verdicts.find(v => v[0] === "Count 1")[1]).toBe("not_proven");
  expect(verdicts.filter(v => v[0] !== "Count 1").every(v => v[1] === "proven")).toBe(true);
});
