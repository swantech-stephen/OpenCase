// Judicial notice (#520): a captured weather page → suggested → fact added (marks the chronology) → request drafted
const { test, expect, openApp } = require("./helpers");

test("capture → suggest → request drafted citing the exhibit", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "US" };
    CaseDocs.add(caseData, { name: "Web capture weather.gov.pdf", pages: [{ rawText: "Daily climate report" }] }, "exhibit");
    const ex = CaseDocs.exhibits(caseData)[0];
    ex.capture = { url: "https://www.weather.gov/climate", finalUrl: "https://www.weather.gov/climate", at: "2026-04-03T12:00:00.000Z", files: [{ name: "a.pdf", sha256: "ab12cd" }] };
    caseData.timeline = [{ date: "2026-04-02", event: `Heavy rain all afternoon #[${ex.id}]` }, { date: "2026-04-03", event: "The ceiling leaked" }];
    renderAll(); openJudicialNotice();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Sources in your case" });
  await expect(dlg.locator(".jn-sugg li")).toHaveCount(1);
  await expect(dlg.locator(".jn-sugg")).toContainText("Official weather records");
  await dlg.getByRole("button", { name: "Use for a fact" }).click();
  await expect(dlg.locator('[name=fact][value="0"]')).toBeChecked();
  await expect(dlg.locator('[name=fact][value="1"]')).not.toBeChecked();
  await dlg.locator("[name=text]").fill("On April 2, 2026, 2.1 inches of rain fell at Atlanta's airport");
  await page.screenshot({ path: info.outputPath("jn-form.png") });
  await dlg.getByRole("button", { name: "Add the fact" }).click();
  await expect(dlg.locator(".jn-facts-list li")).toHaveCount(1);
  await expect(page.locator(".timeline-item .badge-jn")).toHaveCount(1);
  await dlg.getByRole("button", { name: "Draft the request" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "judicial-notice");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("Fed. R. Evid. 201");
  expect(html).toContain("SHA-256 ab12cd");
  const cited = await page.evaluate(() => FilingPackage.citedExhibits(caseData.drafts[0].html.replace(/<[^>]+>/g, " "), CaseDocs.exhibits(caseData).map(e => e.id)));
  expect(cited.length).toBe(1);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  const r = await page.evaluate(async () => AgentTools.get("judicial_notice_status").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.sources[0].requested).toBe(true);
});
