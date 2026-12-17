// Medical leave or pregnancy accommodation (#921): eligibility, a leave entry, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("medical leave: eligibility, leave log, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openMedicalLeave(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Medical leave or pregnancy accommodation" });
  await dialog.getByLabel("Employer", { exact: true }).fill("Acme Foods");
  await dialog.getByLabel("About how many employees").fill("200");
  await dialog.getByLabel("50 or more of them work within 75 miles of me").check();
  await dialog.getByLabel("Started work").fill("2020-01-06");
  await dialog.getByLabel("Hours worked in the last 12 months").fill("1900");
  await dialog.getByLabel("I asked for leave").fill("2024-03-04");
  await expect(dialog.locator(".fml-warn")).toContainText("you meet the FMLA's eligibility rules");
  await dialog.getByLabel("First day off").fill("2024-03-11");
  await dialog.getByLabel("Last day off").fill("2024-03-22");
  await dialog.getByLabel("Leave note").fill("surgery");
  await dialog.getByRole("button", { name: "Add leave" }).click();
  await expect(dialog.locator(".fml-list")).toContainText("10 work days");
  await expect(dialog.locator(".fml-used")).toContainText("about 10 weeks");
  await expect(dialog.getByLabel("Employer", { exact: true })).toHaveValue("Acme Foods");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: Department of Labor summary" }).click();
  await expect(page.getByText('Drafted "FMLA complaint summary for the Department of Labor"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("medical_leave", { set: { firedOn: "2099-04-01" }, add_leave: [{ from: "2099-03-02", to: "2099-03-06" }], draft: "request" }, ctx);
    return { days: r.result.used.days, drafted: r.result.drafted, eligible: r.result.eligibility.eligible, dl: DeadlineRules.list(caseData, { now: "2099-04-02" }).some(x => x.id === "fml-suit") };
  });
  expect(out).toEqual({ days: 15, drafted: "Request for medical leave or accommodation", eligible: true, dl: true });
});
