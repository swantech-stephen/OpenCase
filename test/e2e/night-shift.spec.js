// Night shift (#452): queue long AI jobs, run them one after another, keep the results across a reload, and
// read the morning report. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.timeline = [
    { date: "", event: "Admit that you received Invoice #1042 on March 3.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "", event: "Admit that the roof leaked in April.", status: "Pending", servedBy: "PLAINTIFF" }
  ];
  caseData.interrogatories = [{ text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "", status: "Pending" }];
  caseData.documents = [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
    { rawText: "REQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
    { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Denied." },
    { rawText: "INTERROGATORY NO. 1: Identify every person who inspected the roof.\nANSWER: John Roofer." }
  ] }];
  normalizeCaseData(); saveCaseState(); renderAll();
  setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
};

const answer = user => /Invoice #1042/.test(user) ? { found: true, response: "Admitted.", status: "Admitted", page: "Defendant's Responses, Pg 1", reason: "Request No. 1." }
  : /roof leaked/.test(user) ? { found: true, response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2", reason: "Request No. 2." }
    : /inspected the roof/.test(user) ? { found: true, response: "John Roofer.", status: "Answered", page: "Defendant's Responses, Pg 3", reason: "Interrogatory No. 1." }
      : { found: false, response: "", status: "Pending", page: "", reason: "Not here." };

test("night shift: queued jobs run in turn, the report adds them up, and the suggestions survive a reload", async ({ page }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const user = String(body.messages[1].content).split("\n")[1] || "";
    await new Promise(r => setTimeout(r, 300));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(answer(user)) }]) });
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => { openNightShift(); });
  const dlg = page.locator("dialog .ns");
  await expect(dlg.locator(".ns-job", { hasText: "requests for admission" })).toContainText("(2 waiting)");
  await dlg.locator(".ns-job", { hasText: "requests for admission" }).locator("input").check();
  await dlg.locator(".ns-job", { hasText: "interrogatories" }).locator("input").check();
  await dlg.locator(".ns-job", { hasText: "contradictions" }).locator("input").check();
  await dlg.locator(".ns-stop-at").fill("07:00");
  await dlg.getByRole("button", { name: "Start night shift" }).click();
  await expect(dlg.locator(".ns-heading")).toContainText("stops at 07:00");

  await expect(dlg.locator(".ns-heading")).toContainText("Report", { timeout: 20_000 });
  const lines = dlg.locator(".ns-line");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0)).toHaveClass(/is-done/);
  await expect(lines.nth(0)).toContainText("Searched 2: 2 responses found");
  await expect(lines.nth(0)).toContainText("AI request");
  await expect(lines.nth(1)).toContainText("Searched 1: 1 response found");
  await expect(lines.nth(2)).toHaveClass(/is-skipped/);
  await expect(lines.nth(2)).toContainText("No statements from the other side yet");
  await expect(dlg.locator(".ns-total")).toContainText("3 things to review");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });
  // Nothing in the case changed on its own
  expect(await page.evaluate(() => [caseData.timeline[1].response || "", caseData.interrogatories[0].response])).toEqual(["", ""]);

  // Review takes you to the chronology, where the suggestions wait
  await lines.nth(0).getByRole("button", { name: "Review" }).click();
  await page.evaluate(() => saveCaseState());
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.locator("#timelineList .find-response.is-found")).toHaveCount(2, { timeout: 10_000 });
  const rfa2 = page.locator("#timelineList .timeline-item", { hasText: "roof leaked" });
  await rfa2.getByRole("button", { name: "Accept" }).click();
  expect(await page.evaluate(() => [caseData.timeline[1].response, caseData.timeline[1].status, !!caseData.timeline[1].foundResponse])).toEqual(["Denied.", "Denied", false]);
  // The report is still there after the reload
  await page.evaluate(() => { openNightShift(); });
  await expect(page.locator("dialog .ns .ns-total")).toContainText("3 things to review");
});

test("night shift: stop ends the running job and skips the rest; a reload resumes a shift left running", async ({ page }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    await new Promise(r => setTimeout(r, 2500));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify(answer("")) }]) }).catch(() => {});
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => { startNightShift(["responses-admissions", "responses-interrogatories"]); openNightShift(); });
  const dlg = page.locator("dialog .ns");
  await expect(dlg.locator(".ns-line").nth(0)).toHaveClass(/is-running/);
  await dlg.getByRole("button", { name: "Stop the night shift" }).click();
  await expect(dlg.locator(".ns-line").nth(0)).toHaveClass(/is-stopped/);
  await expect(dlg.locator(".ns-line").nth(1)).toHaveClass(/is-skipped/);
  expect(await page.evaluate(() => NightShift.state(caseData).active)).toBe(false);

  // A shift left running when the page closed carries on after the reload
  await page.evaluate(() => {
    NightShift.start(caseData, ["responses-interrogatories"]);
    NightShift.begin(caseData, caseData.nightShift.jobs[0].id);
    saveCaseState();
  });
  await page.waitForTimeout(800);
  await page.reload();
  await expect.poll(() => page.evaluate(() => (NightShift.state(caseData).jobs[0] || {}).status), { timeout: 15_000 }).toBe("done");
  expect(await page.evaluate(() => NightShift.state(caseData).jobs[0].tries)).toBe(2);
});
