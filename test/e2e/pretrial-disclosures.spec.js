// Pretrial disclosures (#774): mark witnesses and exhibits, see the due date, draft, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("pretrial disclosures: witnesses, exhibits, due date and the draft", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    caseData.caseInfo.jurisdiction = "US";
    caseData.people = [];
    People.add(caseData, { name: "Hazel Hedgehog", role: "Witness", contact: "12 Meadow Lane, 555-0100" });
    People.add(caseData, { name: "Dr. Owl", role: "Expert" });
    const ex = CaseDocs.exhibits(caseData);
    TrialExhibits.set(caseData, [ProductionExport.keyOf(ex[0]), ProductionExport.keyOf(ex[1])]);
  });

  page.evaluate(() => { openPretrialDisclosures(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Pretrial disclosures" });
  await dialog.locator('[data-pd="trialOn"]').fill("2027-03-01");
  await dialog.locator('[data-pd="trialOn"]').dispatchEvent("change");
  await expect(dialog.locator(".pd-due")).toContainText("January 30, 2027");
  await expect(dialog.locator(".pd-missing")).toContainText("No address or phone");
  await dialog.locator("tr", { hasText: "Hazel Hedgehog" }).locator("select").selectOption("will");
  await dialog.locator("tr", { hasText: "P-2" }).locator("select").selectOption("may");
  await expect(dialog.locator("tr", { hasText: "P-2" }).locator("select")).toHaveValue("may");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-pd-draft]").click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => /Pretrial Disclosures/.test(d.title)));
  const html = await page.evaluate(() => caseData.drafts.find(d => /Pretrial Disclosures/.test(d.title)).html);
  expect(html).toContain("26(a)(3)");
  expect(html).toContain("Hazel Hedgehog");
  expect(html).toContain("12 Meadow Lane");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const due = await page.evaluate(() => DeadlineRules.list(caseData, { now: new Date("2027-01-01T12:00:00Z") }).find(e => e.id === "pretrial-disclosures")?.due);
  expect(due).toBe("2027-01-30");

  const out = await page.evaluate(async () => (await AgentTools.call("pretrial_disclosures", { servedOn: "2027-01-20" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.checklist.find(s => /served/.test(s.text)).done).toBe(true);
  expect(out.witnesses.find(w => w.name === "Hazel Hedgehog").plan).toBe("will");
});
