// Whistleblower retaliation (#883): the record, suggested laws and deadlines, the timeline, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("whistleblower: laws, deadlines, timeline, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openWhistleblower(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Whistleblower retaliation" });
  const set = async (k, v) => { const i = dialog.locator(`[data-wbl="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("employer", "Acme Freight");
  await set("reported", "unsafe forklift and an injury");
  await set("reportedOn", "2099-04-15");
  await set("retaliation", "Fired");
  await set("retaliationOn", "2099-05-01");
  await expect(dialog.locator(".wbl-sug")).toHaveCount(1);
  await dialog.locator('[data-wbl-law="osha"]').check();
  await dialog.locator('[data-wbl-law="staa"]').check();
  await expect(dialog.locator(".wbl-due", { hasText: "File by 2099-05-31" })).toBeVisible();
  await dialog.locator('.wbl-add [data-new="on"]').fill("2099-04-20");
  await dialog.locator('.wbl-add [data-new="what"]').fill("Written up for being late");
  await dialog.locator('.wbl-add [data-new="kind"]').selectOption("retaliation");
  await dialog.getByRole("button", { name: "Add to timeline" }).click();
  await expect(dialog.locator(".wbl-list li", { hasText: "Written up for being late" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: complaint worksheet" }).click();
  await expect(page.getByText('Drafted "Worksheet: whistleblower retaliation complaint"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Worksheet: whistleblower retaliation complaint").html)).toContain("file by 2099-05-31");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("whistleblower", { laws: ["nlra"], draft: "timeline" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { laws: r.result.deadlines.map(d => d.id), drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-02" }).filter(d => d.kind === "whistleblower").map(d => d.id) };
  });
  expect(out).toEqual({ laws: ["osha", "staa", "nlra"], drafted: "Timeline: report and retaliation", dl: ["wbl-osha", "wbl-staa", "wbl-nlra"] });
});
