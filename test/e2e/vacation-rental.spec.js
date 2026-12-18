// Vacation rental or hotel problem (#979): booking, problems, reporting window, money, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("vacation rental: booking, problems, report-by date, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openVacationRental(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Vacation rental or hotel problem" });
  for (const [l, v] of [["Place", "Lake cabin"], ["Host or owner", "Lee"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Check-in").fill("2099-06-10");
  await dialog.getByLabel("Check-in").blur();
  await expect(dialog.locator(".vrs-total").first()).toContainText("Report to the platform by 2099-06-13");
  await dialog.getByLabel("Found on").fill("2099-06-11");
  await dialog.getByLabel("Problem", { exact: true }).fill("No heat");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".vrs-list")).toContainText("2099-06-11 · No heat");
  for (const [l, v] of [["Paid ($)", "1200"], ["Other lodging and costs ($)", "300"]]) { await dialog.getByLabel(l).fill(v); await dialog.getByLabel(l).blur(); }
  await expect(dialog.locator(".vrs-total").last()).toContainText("$1,500.00");
  await dialog.getByLabel("Vacation rental documents").setInputFiles({ name: "photo.txt", mimeType: "text/plain", buffer: Buffer.from("mold") });
  await expect(dialog.locator(".vrs-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.vacationRental?.place === "Lake cabin").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: refund claim to Airbnb" }).click();
  await expect(page.getByText('Drafted "Airbnb refund claim: Lake cabin"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("vacation_rental");
    const r = await T.run({ set: { platformToldOn: "2099-06-11", demandSentOn: "2099-06-20" }, draft: "demand" }, ctx);
    return { drafted: r.result.drafted, bad: (await T.run({ set: { platform: "myspace" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "vacation-rental").map(e => e.id).sort() };
  });
  expect(out).toEqual({ drafted: "Demand letter: Lee", bad: "platform is one of airbnb, vrbo, booking, expedia, hotel, direct, other.", deadlines: ["vrs-chargeback", "vrs-respond"] });
});
