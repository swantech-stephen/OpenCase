// Court orders (#1235): read a made-up order, keep it, check its dates and see three calendar entries cited to the
// order's page; the ruling is in After a ruling with its entered date.
const { test, expect, openApp } = require("./helpers");

const PAGE1 = `IN THE SUPERIOR COURT OF MADE-UP COUNTY
ORDER ON PLAINTIFF'S MOTION TO COMPEL
IT IS HEREBY ORDERED that the Motion to Compel is GRANTED in part and DENIED in part.
1. Defendant shall serve full and complete answers to Interrogatories 3 through 7 within fourteen (14) days of the entry of this order.
2. Defendant shall produce the March 2025 maintenance logs on or before June 30, 2026.
3. A hearing on Plaintiff's request for fees is set for July 15, 2026 at 9:00 a.m. in Courtroom 4.`;
const PAGE2 = `SO ORDERED this 2nd day of June, 2026.\n\n/s/ Maria L. Ortiz\nJudge, Superior Court`;

test("Court orders: what it requires goes on the calendar once checked", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([a, b]) => {
    startEmptyCase();
    window.aiAvailable = false;
    CaseDocs.add(caseData, { name: "Order on motion to compel.pdf", pages: [{ rawText: a }, { rawText: b }] }, "exhibit");
    saveCaseState();
  }, [PAGE1, PAGE2]);

  page.evaluate(() => { openOrderReader(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Court orders" });
  await expect(dlg.locator("[data-or-ex] option").first()).toContainText("looks like an order");
  await dlg.getByRole("button", { name: "Read the order" }).click();
  const review = dlg.locator(".or-review");
  await expect(review).toContainText("ORDER ON PLAINTIFF'S MOTION TO COMPEL");
  await expect(review).toContainText("Maria L. Ortiz");
  await expect(review.locator(".or-reqs li")).toHaveCount(3);   // two requirements and the hearing
  await expect(review).toContainText("Due 2026-06-16");
  await expect(review).toContainText("14 days from entry on 2026-06-02");
  if (process.env.OR_SHOT) await page.screenshot({ path: process.env.OR_SHOT });
  await dlg.getByRole("button", { name: "Keep it" }).click();

  const kept = await page.evaluate(() => ({ cal: DeadlineRules.list(caseData).filter(e => e.kind === "order").length, rulings: caseData.rulings, waiting: ToCheck.pending(caseData).filter(x => x.kind === "order").length }));
  expect(kept.cal).toBe(0);           // nothing on the calendar until checked
  expect(kept.waiting).toBe(7);
  expect(kept.rulings[0]).toMatchObject({ title: "ORDER ON PLAINTIFF'S MOTION TO COMPEL", enteredOn: "2026-06-02", kind: "order" });

  await expect(dlg.locator(".or-badge")).toHaveText("7 to check");
  await dlg.getByRole("button", { name: "I checked it all against the order" }).click();
  await page.locator("dialog.app-dialog", { hasText: "Checked against the order?" }).getByRole("button", { name: "Yes, I checked them" }).click();
  await expect(dlg.locator(".or-ok")).toHaveText("Checked");
  await expect(dlg.locator(".or-item")).toContainText("3 on the calendar");

  const cal = await page.evaluate(() => DeadlineRules.list(caseData).filter(e => e.kind === "order").map(e => ({ due: e.due, title: e.title, rule: e.rule })));
  expect(cal.map(e => e.due).sort()).toEqual(["2026-06-16", "2026-06-30", "2026-07-15"]);
  for (const e of cal) expect(e.rule).toContain(", Pg 1");
  expect(cal.find(e => e.due === "2026-07-15").title).toBe("Hearing at 9:00 a.m.");

  // The agent can list it
  const agent = await page.evaluate(() => AgentTools.get("read_order").run({}, { claimEdit: () => null }));
  expect(agent.result.orders[0].requirements.length).toBe(2);
});
