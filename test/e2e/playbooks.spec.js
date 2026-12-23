// Playbooks (Case → Work the case): a set sequence of the app's tools over the whole case, ending in a brief.
// "Where things stand" needs no AI; "Fill in what's missing" suggests and leaves everything for the person; the
// agent runs them with run_playbook.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const loadDemo = () => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); };

test("Where things stand runs without AI and ends in a brief with the way to each thing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(loadDemo);
  await page.evaluate(() => { window.aiAvailable = false; });
  page.evaluate(() => { openPlaybooks(); });
  const dlg = page.locator(".app-dialog", { hasText: "Work the case" });
  const brief = dlg.locator('[data-pb="brief"]');
  // Without a model, the AI playbook says why it can't run, and the others can
  await expect(dlg.locator('[data-pb="fill"]').getByRole("button", { name: "Run" })).toBeDisabled();
  await expect(dlg.locator('[data-pb="fill"]')).toContainText("Needs an AI model");
  await brief.getByRole("button", { name: "Run" }).click();
  await expect(brief.locator(".pb-step.is-done")).toHaveCount(4);
  await expect(brief.locator(".pb-step").nth(1)).toContainText(/open deadlines?, \d+ overdue/);
  await expect(brief.locator(".pb-step").nth(0)).toContainText("Next:");
  // Nothing in the case changed, and the brief is kept for next time
  expect(await page.evaluate(() => Object.keys(caseData.playbookBriefs))).toEqual(["brief"]);
  await brief.locator(".pb-step").nth(1).getByRole("button", { name: "Deadlines" }).click();
  await expect(page.locator(".app-dialog", { hasText: "Rules and dates" }).or(page.locator(".app-dialog .deadlines-dialog")).first()).toBeVisible();
});

test("Fill in what's missing splits testimony and searches for responses; everything waits, and one Undo takes it back", async ({ page }) => {
  const model = await fakeModel(page);
  let atomCalls = 0, findCalls = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    if (name === "atomic_facts") {
      atomCalls++;
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ gaps: [], facts: [{ date: "2025-03-03", fact: "Bob Ray took Ann Lee's car on March 3, 2025.", quote: "Bob Ray took my car" }] })) });
    }
    if (body.response_format) {
      findCalls++;
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ found: true, response: "Denied.", status: "Denied", page: "Their Responses, Pg 1", reason: "Response to Request No. 1." })) });
    }
    return route.fallback();
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Lee"; caseData.caseInfo.defendant = "Bob Ray";
    caseData.timeline = [
      { date: "", event: "Admit that you took the car.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "", event: "On March 3, 2025 Bob Ray took my car and I was upset.", status: "Pending", servedBy: "PLAINTIFF", kind: "testimony" }
    ];
    caseData.documents = [{ id: "Their Responses", tags: ["discovery"], pages: [{ rawText: "REQUEST NO. 1: Admit that you took the car.\nRESPONSE: Denied." }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  });
  page.evaluate(() => { openPlaybooks(); });
  const fill = page.locator(".app-dialog", { hasText: "Work the case" }).locator('[data-pb="fill"]');
  await fill.getByRole("button", { name: "Run" }).click();
  await expect(fill.getByRole("button", { name: "Run" })).toBeVisible({ timeout: 30_000 });
  await expect(fill.locator(".pb-step").nth(0)).toContainText("1 atomic fact");
  await expect(fill.locator(".pb-step").nth(1)).toContainText(/Searched \d+: \d+ found/);
  // Interrogatories and requests for production: nothing waiting, said plainly
  await expect(fill.locator(".pb-step").nth(2)).toContainText("Every one already has a response.");
  expect(atomCalls).toBe(1);
  expect(findCalls).toBeGreaterThan(0);
  // Suggestions wait under the entries; the chronology itself is as it was
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(2);
  expect(await page.evaluate(() => caseData.timeline[1].atoms.filter(a => a.status === "pending").length)).toBe(1);
  expect(await page.evaluate(() => caseData.timeline[0].response || "")).toBe("");
  await fill.locator(".pb-step").nth(0).getByRole("button", { name: "Chronology" }).click();
  await expect(page.locator("#timelineList .atom-sugg")).toHaveCount(1);
});

test("the agent runs a playbook with run_playbook and gets the brief", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(loadDemo);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let result = null;
  model.script = (toolResults, body) => {
    if (toolResults === 0) return sse.toolCalls([["run_playbook", { playbook: "brief" }]]);
    result = JSON.parse(body.messages[body.messages.length - 1].content);
    return sse.text("Three responses are overdue.");
  };
  await page.fill("#chatInput", "Where do things stand in my case?");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(model.requests[0].tools.map(t => t.function.name)).toContain("run_playbook");
  expect(result.brief.map(b => b.step)).toEqual(["What to do next", "Deadlines", "What the case still needs", "Their discovery responses that fall short"]);
  expect(result.brief[1].result).toMatch(/overdue/);
  await expect(page.locator("#chatMessages .chat-step")).toContainText([/Ran the playbook "Where things stand"/]);
});

test("Get ready for a hearing or trial finds contradictions side by side and checks exhibit foundations", async ({ page }) => {
  await fakeModel(page);
  let contraCalls = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    if (name === "contradictions") {
      contraCalls++;
      const user = body.messages[1].content;
      const findings = /Our admission 1/i.test(user) || /\[Fact 1\]/.test(user)
        ? [{ a: { cite: "Fact 1", quote: "never received" }, b: { cite: "Exhibit 1, Pg 1", quote: "Signed for by Bob Ray" }, why: "He denies receiving the notice, but the receipt shows he signed for it.", witness: "Bob Ray" }]
        : [];
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ findings })) });
    }
    return route.fallback();
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Lee"; caseData.caseInfo.defendant = "Bob Ray";
    caseData.timeline = [{ date: "2025-03-01", event: "Bob Ray received the notice.", status: "Denied", response: "Denied. I never received any notice.", servedBy: "PLAINTIFF" }];
    caseData.exhibits = [{ id: "Exhibit 1", userDescription: "Certified mail receipt", pages: [{ rawText: "Certified mail. Signed for by Bob Ray on March 1, 2025." }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  });
  page.evaluate(() => { openPlaybooks(); });
  const trial = page.locator(".app-dialog", { hasText: "Work the case" }).locator('[data-pb="trial"]');
  await trial.getByRole("button", { name: "Run" }).click();
  await expect(trial.getByRole("button", { name: "Run" })).toBeVisible({ timeout: 30_000 });
  // No hearing on the calendar: said plainly, nothing asked of the model
  await expect(trial.locator(".pb-step").nth(1)).toContainText("No hearing or trial date");
  await expect(trial.locator(".pb-step").nth(2)).toContainText("1 new contradiction to review");
  await expect(trial.locator(".pb-step").nth(3)).toContainText(/1 exhibit of 1 still needs something before it can be admitted: Exhibit 1/);
  expect(contraCalls).toBeGreaterThan(0);
  expect(await page.evaluate(() => Contradictions.open(caseData).length)).toBe(1);
  await trial.locator(".pb-step").nth(2).getByRole("button", { name: "Find contradictions" }).click();
  await expect(page.locator(".app-dialog .contradictions")).toContainText("Signed for by Bob Ray");
});

test("a records matter is offered the records playbooks; Where my records stand reads them and changes nothing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  await page.evaluate(() => { window.aiAvailable = false; });
  const parts = () => page.evaluate(() => Object.fromEntries(Object.entries(caseData).filter(([k]) => k !== "playbookBriefs" && k !== "caseHash").map(([k, v]) => [k, CaseHash.hashString(JSON.stringify(v) || "")])));
  const before = await parts();
  page.evaluate(() => { openPlaybooks(); });
  const dlg = page.locator(".app-dialog", { hasText: "Work your records" });
  await expect(dlg.locator("[data-pb]")).toHaveCount(4);
  expect(await dlg.locator("[data-pb]").evaluateAll(els => els.map(el => el.dataset.pb))).toEqual(["records-brief", "month-end", "tax-time", "before-sharing"]);
  await expect(dlg).not.toContainText(/the case|exhibit/i);

  for (const [id, steps] of [["records-brief", 5], ["month-end", 4], ["tax-time", 5], ["before-sharing", 2]]) {
    const card = dlg.locator(`[data-pb="${id}"]`);
    await card.getByRole("button", { name: "Run" }).click();
    await expect(card.locator(".pb-step.is-done")).toHaveCount(steps, { timeout: 20000 });
    await expect(card).not.toContainText("Couldn't finish");
  }
  await expect(dlg.locator('[data-pb="records-brief"] .pb-step').nth(4)).toContainText("Next: Farmers market stall permit");
  await expect(dlg.locator('[data-pb="records-brief"] .pb-step').nth(1)).toContainText(/\d+ areas hold records/);
  await expect(dlg.locator('[data-pb="tax-time"] .pb-step').first()).toContainText("Tax-time packet");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  await expect(dlg.locator('[data-pb="before-sharing"] .pb-step').nth(1)).toContainText("to review before sharing");
  // The way to the thing: a step with something to look at opens its window
  await dlg.locator('[data-pb="before-sharing"] .pb-step').first().getByRole("button", { name: "Sort my papers" }).click();
  await expect(page.locator(".app-dialog .paper-sort")).toBeVisible();
  // Nothing in the matter changed but the kept briefs
  expect(await parts()).toEqual(before);
  expect(await page.evaluate(() => Object.keys(caseData.playbookBriefs).sort())).toEqual(["before-sharing", "month-end", "records-brief", "tax-time"]);
});

test("the records main screen offers last month's close in a month's first week; Not now puts it off (#1398)", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 3, 10, 0));   // October 3: the farm sample has September's feed order
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  const offer = page.locator('#nextStepsList [data-step="offer-month-2026-09"]');
  await expect(offer).toContainText("Close out September 2026");
  await expect(page.locator("#nextStepsList [data-step^='offer-tax']")).toHaveCount(0);
  if (process.env.SHOT) await page.locator("#nextStepsSection").screenshot({ path: process.env.SHOT });

  // Its button opens the playbooks at that one; running it looks back at September
  await offer.getByRole("button", { name: "Close out the month" }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Work your records" });
  const card = dlg.locator('[data-pb="month-end"]');
  await expect(card).toHaveClass(/is-asked/);
  await card.getByRole("button", { name: "Run" }).click();
  await expect(card.locator(".pb-step.is-done")).toHaveCount(4, { timeout: 20000 });
  await expect(card.locator(".pb-step").first()).toContainText("September 2026");
  await expect(card.locator(".pb-step").first()).toContainText("$186.40");
  await dlg.getByRole("button", { name: "Close" }).click();

  // Not now: gone for September, and one Undo brings it back
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toHaveCount(0);
  expect(await page.evaluate(() => caseData.recordsOffersOff)).toEqual(["month-2026-09"]);
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", /putting off a suggestion/);
  await page.locator("#undoBtn").click();
  await expect(offer).toHaveCount(1);

  // On the 20th it isn't offered
  await page.clock.setFixedTime(new Date(2026, 9, 20, 10, 0));
  await page.evaluate(() => renderNextSteps());
  await expect(offer).toHaveCount(0);
});
