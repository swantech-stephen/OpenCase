// Landlord entry (#1011): entries with flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("landlord entry: short notice and odd hours flagged, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openLandlordEntry(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Landlord entry and privacy" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Landlord", "Acme");
  await fill("Address", "4 Oak");
  await fill("Last complaint or repair request", "2099-10-01");
  await dialog.getByLabel("Date", { exact: true }).fill("2099-10-10");
  await dialog.getByLabel("Time", { exact: true }).fill("21:30");
  await dialog.getByLabel("Reason given").selectOption("inspection");
  await dialog.getByLabel("Who came in").fill("Property manager");
  await dialog.locator('[data-lne-act="entry"]').click();
  await expect(dialog.locator(".lne-list")).toContainText("short notice");
  await expect(dialog.locator(".lne-list")).toContainText("odd hour");
  await expect(dialog.locator(".lne-list")).toContainText("after complaint");
  await dialog.getByLabel("Date", { exact: true }).fill("2099-10-20");
  await dialog.getByLabel("Time", { exact: true }).fill("10:00");
  await dialog.getByLabel("Told on").fill("2099-10-18T10:00");
  await dialog.getByLabel("How you were told").selectOption("text");
  await dialog.getByLabel("Reason given").selectOption("repair");
  await dialog.locator('[data-lne-act="entry"]').click();
  await expect(dialog.locator(".lne-list li").nth(1)).toContainText("48 hours' notice");
  await expect(dialog.locator(".lne-total")).toContainText("1 of 2 entries");
  await dialog.getByLabel("Landlord entry documents").setInputFiles({ name: "texts.txt", mimeType: "text/plain", buffer: Buffer.from("Texts") });
  await expect(dialog.locator(".lne-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.landlordEntry?.landlord === "Acme").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for proper notice" }).click();
  await expect(page.getByText("Drafted \"Request for notice before entry: Acme\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("landlord_entry");
    const r = await T.run({ set: { letterOn: "2099-10-22" }, add_entry: { date: "2099-10-25", time: "07:00" }, draft: "log" }, ctx);
    return { short: r.result.analysis.short, drafted: r.result.drafted, bad: (await T.run({ add_entry: { date: "2099-10-26", permission: "maybe" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "landlord-entry").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ short: ["E1", "E3"], drafted: "Log of landlord entries: 4 Oak", bad: "permission is yes, no or absent.", deadlines: [["lne-reply", "2099-11-05"]] });
});
