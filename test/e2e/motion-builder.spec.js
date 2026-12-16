// Motion builder (issue #270): draft a motion from the case file; facts keep only citations that point at something
// in the case, law outside the library is listed to check, the draft opens; the agent tool does the same
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const DRAFT = {
  introduction: "Plaintiff moves to compel complete answers under O.C.G.A. § 9-11-37.",
  facts: [
    { text: "The wolf blew the straw house down.", cites: ["#[Exhibit 1, Pg 1]"] },
    { text: "A fact with a made-up citation.", cites: ["#[Exhibit 99, Pg 4]"] }
  ],
  argument: [{ heading: "The answers are evasive", paragraphs: ["Evasive answers are failures to answer. Smith v. Jones, 123 Ga. App. 456."] }],
  relief: "Order full answers within 10 days."
};

test("motion builder drafts a cited motion, drops a bad citation, flags outside law, and the agent tool reuses it", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  let asked = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "motion_draft") {
      asked++;
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(DRAFT)) });
    }
    return route.fallback();
  });
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  });

  await page.evaluate(() => { openMotionBuilder(); });
  const dlg = page.locator(".app-dialog", { hasText: "Motion builder" });
  await expect(dlg.locator("[data-mb-kind] option")).toHaveCount(6);
  await dlg.locator("[data-mb-focus]").fill("Interrogatory answers are evasive");
  await dlg.locator("[data-mb-build]").click();
  await expect(dlg.locator("[data-mb-status]")).toContainText("is in your drafts", { timeout: 15000 });
  await expect(dlg.locator("[data-mb-status]")).toContainText("1 citation that pointed at nothing in the case was left out");
  await expect(dlg.locator("[data-mb-status]")).toContainText("123 Ga. App. 456");
  if (process.env.MOTION_SHOT) await dlg.screenshot({ path: process.env.MOTION_SHOT });

  const d = await page.evaluate(() => ({ type: caseData.drafts[0].type, title: caseData.drafts[0].title, html: caseData.drafts[0].html, check: !!caseData.drafts[0].citationCheck }));
  expect(d.type).toBe("motion");
  expect(d.html).toContain("STATEMENT OF FACTS");
  expect(d.html).toContain("#[Exhibit 1, Pg 1]");
  expect(d.html).not.toContain("Exhibit 99");
  expect(d.check).toBe(true);

  const out = await page.evaluate(() => AgentTools.get("draft_motion").run({ motion: "compel" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.step.text).toContain("Drafted");
  expect(out.result.citationsLeftOut).toBe(1);
  expect(asked).toBe(2);
  const bad = await page.evaluate(() => AgentTools.get("draft_motion").run({ motion: "nope" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(bad.error).toContain("Unknown motion");
});
