// Discovery deficiency tracker (issue #274): their responses rated from the wording, an AI suggestion accepted,
// then the meet-and-confer letter (logged) and the motion to compel with Exhibit A quoting each response
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("rate their responses, accept an AI suggestion, draft the letter and the motion to compel", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "deficiency_rating") {
      const user = body.messages[body.messages.length - 1].content;
      const reply = /Identify the roofer/.test(user) ? { status: "evasive", reason: "Gives a company name but no contact person or phone number." } : { status: "complete", reason: "Answers the question." };
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
    }
    return route.fallback();
  });
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.interrogatories = [
      { id: "i1", servedBy: "PLAINTIFF", text: "Identify every inspector.", response: "Defendant objects to this interrogatory as overly broad.", status: "Objection", servedOn: "2026-01-05" },
      { id: "i2", servedBy: "PLAINTIFF", text: "Identify the roofer.", response: "Acme Roofing, LLC.", status: "Answered", servedOn: "2026-01-05" }
    ];
    caseData.documentRequests = [];
    saveCaseState();
  });

  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^Discovery deficiencies/ }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Discovery deficiencies" });
  const row1 = dlg.locator(".def-row", { hasText: "Interrog. 1" });
  const row2 = dlg.locator(".def-row", { hasText: "Interrog. 2" });
  await expect(row1.locator("[data-status]")).toHaveValue("objection");
  await expect(row2.locator("[data-status]")).toHaveValue("");
  await expect(dlg.locator(".def-count")).toHaveText("1 deficient of 2");

  await dlg.getByRole("button", { name: "Suggest ratings with AI" }).click();
  await expect(row2.locator(".def-suggest")).toContainText("no contact person");
  await row2.getByRole("button", { name: "Accept" }).click();
  await expect(row2.locator("[data-status]")).toHaveValue("evasive");
  await expect(dlg.locator(".def-count")).toHaveText("2 deficient of 2");

  if (process.env.DEF_SHOT) await dlg.screenshot({ path: process.env.DEF_SHOT });
  await dlg.getByRole("button", { name: "Draft letter" }).click();
  await expect(page.locator("#pleadingModal")).toBeVisible();   // the letter opens in the draft editor
  await page.evaluate(() => closeDraftEditor());
  await dlg.getByRole("button", { name: "Draft motion to compel" }).click();
  const out = await page.evaluate(() => ({
    titles: caseData.drafts.map(d => d.title),
    letter: caseData.drafts.find(d => d.type === "discovery-deficiency-letter").html,
    motion: caseData.drafts.find(d => d.type === "motion-to-compel").html,
    logged: (caseData.correspondence || []).map(c => c.topic)
  }));
  expect(out.titles).toEqual(expect.arrayContaining(["Discovery Deficiency Letter", "Motion to Compel Discovery Responses"]));
  expect(out.letter).toContain("Interrogatory No. 2:");
  expect(out.letter).toContain("no contact person");
  expect(out.logged).toContain("Deficient discovery responses");
  expect(out.motion).toContain("EXHIBIT A");
  expect(out.motion).toContain("Defendant objects to this interrogatory as overly broad.");
  expect(out.motion).toMatch(/sent a letter to Opposing counsel regarding Deficient discovery responses/);
});
