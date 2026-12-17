// Personal data requests (#892): add a request, its clock, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("data requests: add, clock, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openDataRequests(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Personal data requests" });
  await dialog.getByLabel("Company", { exact: true }).fill("Acme Apps");
  await dialog.locator('.dsr-add [data-new="law"]').selectOption("ccpa");
  await dialog.getByRole("button", { name: "Add request" }).click();
  await expect(dialog.locator(".dsr-status", { hasText: "Not sent yet" })).toBeVisible();
  const sent = dialog.getByLabel("Sent, Acme Apps", { exact: true });
  await sent.fill("2020-01-01"); await sent.dispatchEvent("change");
  await expect(dialog.locator(".dsr-status.is-late", { hasText: "No answer by 2020-02-15" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft follow-up" }).click();
  await expect(page.getByText('Drafted "Follow-up on privacy request: Acme Apps"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("data_requests", { add: [{ company: "Carrier Co", law: "tx", kind: "access", sentOn: "2099-01-01" }] }, { claimEdit: () => null, fail: e => ({ error: e }) });
    const c = r.result.requests.find(x => x.company === "Carrier Co");
    const d = await AgentTools.call("data_requests", { draft: "request", draftId: c.id }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { stage: c.stage, due: c.due, drafted: d.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-02" }).some(x => x.id === `dsr-${c.id}-waiting`) };
  });
  expect(out).toEqual({ stage: "waiting", due: "2099-02-15", drafted: "Send me my data: Carrier Co", dl: true });
});
