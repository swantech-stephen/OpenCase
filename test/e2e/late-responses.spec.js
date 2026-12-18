// Late discovery responses (#645): enter the date their response was served, see it flagged late with the rule,
// the letter and motion say so, and the agent tool finds it and can record a served date.
const { test, expect, openApp } = require("./helpers");

test("a late response is flagged, goes in the letter and motion, and the agent tool finds it", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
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
  await expect(row1.locator(".def-late")).toHaveCount(0);
  await row1.locator("[data-responded]").fill("2026-03-02");
  await row1.locator("[data-responded]").dispatchEvent("change");
  await expect(dlg.locator(".def-row", { hasText: "Interrog. 1" }).locator(".def-late")).toContainText("objections may have been waived");
  await expect(dlg.locator(".def-row", { hasText: "Interrog. 1" }).locator(".def-late")).toContainText(/33\(b\)\(4\)|9-11-37/);
  if (process.env.SHOT) await dlg.locator(".def-row", { hasText: "Interrog. 1" }).screenshot({ path: process.env.SHOT });

  const html = await page.evaluate(() => {
    makeDeficiencyNotice();
    makeMotionToCompel();
    return { letter: caseData.drafts.find(d => d.type === "discovery-deficiency-letter").html, motion: caseData.drafts.find(d => d.type === "motion-to-compel").html };
  });
  expect(html.letter).toContain("Responses served after they were due");
  expect(html.motion).toContain("served some responses after they were due");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.call("check_late_responses", { set: [{ request: "Interrog. 2", servedOn: "2026-03-05" }] }, ctx);
  });
  const res = out.result;
  expect(res.recorded).toEqual(["Interrog. 2"]);
  expect(res.late.map(r => r.request).sort()).toEqual(["Interrog. 1", "Interrog. 2"]);
});
