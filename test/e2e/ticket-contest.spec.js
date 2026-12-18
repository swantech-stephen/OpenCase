// Parking or traffic ticket (#1031): tickets with windows and flags, reasons, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("ticket contest: window, reasons, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTicketContest(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Parking or traffic ticket" });
  const soon = await page.evaluate(() => new Date(Date.now() - 18 * 86400000).toISOString().slice(0, 10));
  await dialog.getByLabel("Ticket number").fill("PK123");
  await dialog.getByLabel("Written on").fill(soon);
  await dialog.getByLabel("Amount").fill("65");
  await dialog.getByLabel("Amount").press("Enter");
  await expect(dialog.locator(".tkt-list")).toContainText("T1 Parking PK123");
  await expect(dialog.locator(".tkt-list")).toContainText("contest soon");
  await expect(dialog.locator(".tkt-warn")).toContainText("pick the reasons that fit");
  await dialog.locator('[data-tkt-id="T1"][data-tkt-defense="meter"]').check();
  await expect(dialog.locator(".tkt-warn")).not.toContainText("pick the reasons that fit");
  await dialog.locator('[data-tkt-id="T1"][data-tkt-field="agency"]').fill("City Parking");
  await dialog.locator('[data-tkt-id="T1"][data-tkt-field="agency"]').press("Enter");
  await dialog.getByLabel("Ticket documents").setInputFiles({ name: "meter.txt", mimeType: "text/plain", buffer: Buffer.from("meter photo") });
  await expect(dialog.locator(".tkt-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.ticketContest).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft for T1" }).click();
  await expect(page.getByText("Drafted \"Ticket contest: PK123\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("ticket_contest");
    const r = await T.run({ add_ticket: { number: "CAM9", kind: "camera", issuedOn: "2026-01-05", soldOn: "2025-12-01" }, draft: "hearing", ticket: "T2" }, ctx);
    return { notMine: r.result.analysis.rows.find(x => x.id === "T2").notMine, drafted: r.result.drafted, bad: (await T.run({ update_ticket: { id: "T2", stage: "lost" } }, ctx)).error,
      agency: r.result.record.tickets[0].agency, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "ticket-contest").map(e => e.id).sort() };
  });
  expect(out).toEqual({ notMine: true, drafted: "Ticket hearing request: CAM9", bad: expect.stringMatching(/stage is one of/), agency: "City Parking", deadlines: ["tkt-T1-contest", "tkt-T2-contest"] });
});
