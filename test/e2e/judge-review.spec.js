// Read it as the judge (#630): plain checks plus subagents reading parts of the draft and the other side's view.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const DRAFT = `<h2>MOTION TO COMPEL</h2>
<p>Plaintiff moves the Court to compel Defendant to answer Interrogatories 3 and 7.</p>
<p>On March 4, 2024, Defendant served answers that said only "see documents." (Ex. 3 at 2)</p>
<p>Defendant's manager told Plaintiff on April 2, 2024 that the ledger existed.</p>
<p>WHEREFORE, Plaintiff respectfully asks the Court to order full answers within 14 days.</p>`;

async function start(page) {
  await fakeModel(page);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    asked.push(body);
    const name = body.response_format?.json_schema?.name;
    const reply = name === "their_opposition"
      ? { arguments: [
        { argument: "Their answers point to documents under Rule 33(d), which is enough.", strength: "strong", answer: "The manager said a ledger exists, and it wasn't produced.", fact: 1 },
        { argument: "Plaintiff never conferred before filing.", strength: "moderate", answer: "", fact: 0 }] }
      : { issues: [{ paragraph: 2, kind: "rule", problem: "Doesn't say which rule allows a motion to compel.", fix: "Cite the rule for motions to compel." }] };
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
  });
  await openApp(page);
  await page.evaluate(html => {
    startEmptyCase();
    caseData.timeline = [{ date: "2024-04-02", event: "Defendant's manager said the ledger exists.", status: "Pending" }];
    createDraft("motion", "Motion to Compel Discovery", html);
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  }, DRAFT);
  return asked;
}

test("the judge's read lists plain checks and subagent points, and what they may argue back", async ({ page }) => {
  const asked = await start(page);
  await page.locator("#draftsList [data-judge-review]").first().evaluate(b => b.click());
  const box = page.locator("#judgeReviewBox");
  await box.getByRole("button", { name: "Read it as the judge" }).click();
  await expect(box.locator(".jr-issue")).toHaveCount(3);
  await expect(box.locator(".jr-issue").first()).toContainText("No rule, statute or case is cited");
  await expect(box.locator('.jr-issue:has-text("Paragraph 4")')).toContainText("States facts with no record cite");
  await expect(box.locator(".jr-opp")).toHaveCount(2);
  await expect(box.locator(".jr-opp.is-unanswered")).toContainText("never conferred");
  await expect(box.locator(".jr-opp").first()).toContainText("From the chronology: 2024-04-02");
  expect(asked.filter(b => b.response_format?.json_schema?.name === "judge_read").length).toBeGreaterThan(0);
  await box.locator(".jr-issue").first().getByRole("button", { name: "Dismiss" }).click();
  await expect(box.locator(".jr-issue.is-dismissed")).toHaveCount(1);
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  // The draft itself is unchanged
  expect(await page.evaluate(() => caseData.drafts[0].html.includes("Interrogatories 3 and 7"))).toBe(true);
});

test("the agent tool returns the same review", async ({ page }) => {
  await start(page);
  const ctx = "({ claimEdit: () => null, fail: error => ({ result: { error } }) })";
  const r = await page.evaluate(async c => (await AgentTools.call("review_as_judge", { draft: "compel" }, eval(c))).result, ctx);
  expect(r.draft).toBe("Motion to Compel Discovery");
  expect(r.issues.map(i => i.paragraph)).toEqual(["whole draft", 4, 2]);
  expect(r.theirArguments[1].answer).toContain("nothing in the chronology");
});
