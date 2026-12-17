// Prison grievances (#890): setup, a grievance through its levels, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("prison grievances: levels, status, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openPrisonGrievance(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Prison or jail grievances" });
  const set = async (k, v) => { const i = dialog.locator(`[data-pgv="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-pgv="system"]').selectOption("bop");
  await set("facility", "FCI Example");
  await set("idNumber", "12345-678");
  await dialog.getByLabel("What happened").fill("Denied insulin for two days");
  await dialog.getByLabel("Incident date").fill("2099-05-03");
  await dialog.getByRole("button", { name: "Add grievance" }).click();
  await expect(dialog.locator(".pgv-status", { hasText: "by 2099-05-23" })).toBeVisible();
  const step = async (lv, field, v) => { const i = dialog.locator(`[data-pgv-step][data-level="${lv}"][data-field="${field}"]`); if (field === "result") await i.selectOption(v); else { await i.fill(v); await i.dispatchEvent("change"); } };
  await step(0, "filedOn", "2099-05-10");
  await step(0, "answeredOn", "2099-05-20");
  await step(0, "result", "denied");
  await expect(dialog.locator(".pgv-status", { hasText: "2099-06-09" })).toBeVisible();
  await dialog.getByLabel("Witness name").fill("Lee");
  await dialog.getByRole("button", { name: "Add witness" }).click();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: exhaustion timeline" }).click();
  await expect(page.getByText('Drafted "Exhaustion of administrative remedies"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const id = PrisonGrievance.read(caseData).grievances[0].id;
    const dl = DeadlineRules.list(caseData, { now: "2099-05-21" }).some(d => d.id.startsWith("pgv-"));
    const r = await AgentTools.call("prison_grievance", { step: [{ id, level: "1", filedOn: "2099-06-01", answeredOn: "2099-06-20", result: "denied" }, { id, level: "2", filedOn: "2099-07-01", answeredOn: "2099-07-30", result: "denied" }], draft: "records" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, stage: r.result.status[0].stage, dl };
  });
  expect(out).toEqual({ drafted: "Request for my grievance records", stage: "exhausted", dl: true });
});
