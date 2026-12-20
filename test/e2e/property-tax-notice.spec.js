// Reading the property tax notice (#1202): read an assessment notice exhibit, check it, confirm, the values with the
// change from last year, the printed appeal date on the calendar, and the agent tool's read_notice.
const { test, expect, openApp } = require("./helpers");

const NOTICE = `ANNUAL NOTICE OF ASSESSMENT\nFulton County Board of Assessors\nNotice Date: 05/30/2099\nTax Year: 2099\nParcel ID: 14 0123 0004 056 7\nOwner: JORDAN SAMPLE\nProperty Address: 123 ELM ST\nLAST DATE TO FILE A WRITTEN APPEAL: 07/14/2099\n                 Previous Year Fair Market Value     Current Year Fair Market Value\nLand             60,000                              65,000\nImprovements     210,000                             265,000\nTotal            270,000                             330,000\nHomestead Exemption: H1`;

test("property tax notice: read, check, confirm, calendar, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(n => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "NOTICE", userDescription: "Assessment notice", pages: [{ rawText: n }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openPropertyTax();
  }, NOTICE);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Property tax appeal" });
  await dialog.getByLabel("Notice to read").selectOption({ label: await page.evaluate(() => { const x = CaseDocs.exhibits(caseData).find(e => e.userDescription === "Assessment notice"); return `${x.id} · Assessment notice`; }) });
  await dialog.getByRole("button", { name: "Read it" }).click();
  const ptn = dialog.locator(".ptn");
  await expect(ptn).toContainText("check it against the notice");
  await expect(ptn.locator(".ptn-fields")).toContainText("Appeal by (printed)2099-07-14");
  await expect(ptn.locator(".ptn-fields")).toContainText("LAST DATE TO FILE A WRITTEN APPEAL: 07/14/2099");
  await expect(ptn.locator(".ptn-values")).toContainText("Total market value$270,000$330,000+$60,000 (+22.2%)");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Confirm and fill in" }).click();
  await expect(page.getByText("Filled in from the notice. The appeal date is on the calendar.")).toBeVisible();
  await expect(dialog.getByLabel("Parcel number")).toHaveValue("14 0123 0004 056 7");
  await expect(dialog.getByLabel("Market value on the notice ($)")).toHaveValue("330000");
  await expect(dialog.getByLabel("Homestead (your main home)")).toHaveValue("claimed");
  await expect(dialog.locator(".ptx-due")).toContainText("Appeal due 2099-07-14");
  await expect(dialog.locator(".ptx-info")).toContainText("+22.2% (+$60,000) from last year");
  await expect(dialog.locator(".ptn")).toContainText("Filled in from");
  const due = await page.evaluate(() => DeadlineRules.list(caseData).filter(e => e.kind === "property-tax").map(e => [e.due, e.rule]));
  expect(due).toEqual([["2099-07-14", "Appeal deadline printed on the notice dated 2099-05-30"]]);
  await page.evaluate(() => document.querySelector("dialog.app-dialog[open]")?.close());
  page.evaluate(() => { openDeadlines(); });
  await expect(page.getByText("File the property tax appeal (parcel 14 0123 0004 056 7)").first()).toBeVisible();
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  const out = await page.evaluate(async () => {
    const id = CaseDocs.exhibits(caseData).find(e => e.userDescription === "Assessment notice").id;
    const r = await AgentTools.call("property_tax", { read_notice: id }, { caseData, run: { mode: "agent" }, claimEdit: () => null });
    return { owner: r.result.notice.fields.owner, total: r.result.notice.values.total.current, accepted: r.result.accepted };
  });
  expect(out).toEqual({ owner: "JORDAN SAMPLE", total: 33000000, accepted: false });
});
