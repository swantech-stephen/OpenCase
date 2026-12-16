// Respond to their motion (#480): pick their motion, the breakdown's arguments go to the model in order, the
// response is titled after their motion, the deadline comes from the service log; the agent tool does the same.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const DRAFT = {
  introduction: "Plaintiff opposes the motion to dismiss.",
  facts: [{ text: "The invoice shows $500 due.", cites: ["#[Exhibit 1, Pg 1]"] }],
  argument: [{ heading: "Their claim that Plaintiff never paid is contradicted", paragraphs: ["The record shows otherwise."] }],
  relief: "Deny the motion."
};

test("respond to their motion: arguments in order, titled after it, with the response deadline", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  const prompts = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "motion_draft") {
      prompts.push(body.messages.map(m => m.content).join("\n"));
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(DRAFT)) });
    }
    return route.fallback();
  });
  const ref = await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData();
    caseData.documents.push({ id: "their-mtd", name: "mtd.pdf", tags: ["discovery"],
      pages: [{ rawText: "DEFENDANT'S MOTION TO DISMISS\nThe complaint fails to state a claim." }, { rawText: "Plaintiff never paid." }] });
    const r = MotionBuilder.theirMotion(caseData, "motion to dismiss").ref;
    caseData.briefBreakdowns = [{ id: "bb-1", ref: r, title: "x", at: new Date().toISOString(), claims: [
      { page: `${r}, Pg 1`, type: "law", quote: "The complaint fails to state a claim.", cites: [], status: "no_authority", note: "" },
      { page: `${r}, Pg 2`, type: "fact", quote: "Plaintiff never paid.", cites: [], status: "contradicted", checkedPage: "Exhibit 1, Pg 1", checkedQuote: "Total", note: "" }
    ] }];
    caseData.service = [{ id: "S1", paper: "Defendant's Motion to Dismiss", kind: "motion", direction: "on-us", method: "hand", on: "2025-03-05" }];
    saveCaseState(); renderAll();
    window.aiAvailable = true;
    return r;
  });

  await page.evaluate(() => { openMotionBuilder("respond"); });
  const dlg = page.locator(".app-dialog", { hasText: "Motion builder" });
  await expect(dlg.locator("[data-mb-against]")).toBeVisible();
  await dlg.locator("[data-mb-their]").selectOption(ref);
  await expect(dlg.locator("[data-mb-their-note]")).toContainText("2 arguments from your breakdown");
  await expect(dlg.locator("[data-mb-their-note]")).toContainText("Response due");
  if (process.env.RESPOND_SHOT) await dlg.screenshot({ path: process.env.RESPOND_SHOT });
  await dlg.locator("[data-mb-build]").click();
  await expect(dlg.locator("[data-mb-status]")).toContainText("is in your drafts", { timeout: 15000 });
  await expect(dlg.locator("[data-mb-status]")).toContainText("Your response is due");
  expect(prompts[0]).toMatch(/THEIR ARGUMENTS, in order[^]*1\.[^]*fails to state a claim[^]*2\.[^]*never paid/);
  const d = await page.evaluate(() => ({ title: caseData.drafts[0].title, against: caseData.drafts[0].against }));
  expect(d.title).toBe("Response in Opposition to Defendant's Motion to Dismiss");
  expect(d.against).toBe(ref);

  const out = await page.evaluate(r => AgentTools.get("draft_motion").run({ motion: "respond", against: r },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }), ref);
  expect(out.result.against.arguments).toBe(2);
  expect(out.result.responseDue).toMatch(/^2025-0[34]-\d\d$/);
  const bad = await page.evaluate(() => AgentTools.get("draft_motion").run({ motion: "respond" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(bad.error).toContain("Name their motion");
});
