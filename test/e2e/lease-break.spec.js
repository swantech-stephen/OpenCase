// Breaking a lease early (#961): the lease, a reason with proof as an exhibit, notice date and rent at stake, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("lease break: lease, reason, proof, notice date, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openLeaseBreak(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Breaking a lease early" });
  for (const [l, v] of [["Address", "12 Elm St #4"], ["Monthly rent ($)", "2000"], ["Days' notice required", "30"]]) {
    await dialog.getByLabel(l, { exact: true }).fill(v);
    await dialog.getByLabel(l, { exact: true }).blur();
  }
  await dialog.getByLabel("Lease ends").fill("2099-07-31");
  await dialog.getByLabel("Lease ends").blur();
  await dialog.getByLabel("Moving out on").fill("2099-01-31");
  await dialog.getByLabel("Moving out on").blur();
  await expect(dialog.locator(".lbk-info")).toContainText("Notice due by 2099-01-01");
  await expect(dialog.locator(".lbk-info")).toContainText("Rent left after 2099-01-31: $11,907.89");
  await dialog.getByLabel("Military orders (SCRA)").check();
  await expect(dialog.locator(".lbk-plain")).toContainText("Servicemembers Civil Relief Act");
  await dialog.getByLabel("Proof for leaving early").setInputFiles({ name: "pcs-orders.txt", mimeType: "text/plain", buffer: Buffer.from("PCS orders, report 2099-02-15") });
  await expect(dialog.locator(".lbk-proof")).toContainText("Added:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.leaseBreak?.reason === "military").length)).toBe(1);
  await dialog.getByLabel("Notice sent on").fill("2098-12-20");
  await dialog.getByLabel("Notice sent on").blur();
  await expect(dialog.locator(".lbk-info")).toContainText("Lease ends under the SCRA on 2099-01-31");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: notice to end the lease" }).click();
  await expect(page.getByText('Drafted "Notice of early lease termination: 12 Elm St #4"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("lease_break");
    const r = await T.run({ set: { reason: "job", noticeSentOn: "" }, draft: "rerent" }, ctx);
    return { scra: r.result.analysis.scraEnd, drafted: r.result.drafted, bad: (await T.run({ set: { reason: "bored" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "lease-break").map(e => e.id).sort() };
  });
  expect(out).toEqual({ scra: "", drafted: "Re-renting the unit: 12 Elm St #4", bad: "reason is one of military, dv, health, unlivable, job, other.", deadlines: ["lbk-moveout", "lbk-notice", "lbk-rerent"] });
});
