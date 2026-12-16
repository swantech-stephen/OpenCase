// Enforce a court order (#544): add the order, list what it required, log a failure with proof, record conferral,
// draft the motion for contempt and its proposed order; the agent tools
const { test, expect, openApp } = require("./helpers");

test("enforce a court order: log a violation and draft the motion and proposed order", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { jurisdiction: "US", plaintiff: "Ann Lee", defendant: "Bob Rayburn" });
    caseData.partyRole = "Plaintiff";
    CaseDocs.add(caseData, { name: "Order granting motion to compel.pdf", pages: [{ rawText: "ORDERED to produce" }] }, "exhibits");
    CaseDocs.add(caseData, { name: "Letter to counsel.pdf", pages: [{ rawText: "You have not produced" }] }, "exhibits");
    saveCaseState(); renderAll();
    openEnforceOrders();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".en") });
  await dlg.locator(".en-new-title").fill("Order granting motion to compel");
  await expect(dlg.locator(".en-new-doc option", { hasText: "looks like an order" })).toHaveCount(1);
  await dlg.locator(".en-new-doc").selectOption("Exhibit 1");
  await dlg.locator(".en-new-on").fill("2026-03-03");
  await dlg.locator(".en-new-discovery").check();
  await dlg.locator(".en-add-order").click();
  await dlg.locator(".en-r-text").fill("Produce all text messages with the property manager");
  await dlg.locator(".en-r-due").fill("2026-03-17");
  await dlg.locator(".en-add-req-btn").click();
  await expect(dlg.locator(".en-req")).toContainText("Produce all text messages");
  await dlg.locator(".en-log summary").click();
  await dlg.locator(".en-v-on").fill("2026-03-18");
  await dlg.locator(".en-v-text").fill("Nothing was produced by the deadline.");
  await dlg.locator(".en-v-proof").selectOption(["Exhibit 2"]);
  await dlg.locator(".en-log-btn").click();
  await expect(dlg.locator(".en-viol")).toContainText("Proof: Exhibit 2");
  await expect(dlg.locator(".en-status")).toHaveValue("violated");
  await expect(dlg.locator(".en-gaps")).toContainText("Confer");
  await dlg.locator(".en-c-on").fill("2026-03-19");
  await dlg.locator(".en-c-how").fill("email");
  await dlg.locator(".en-c-how").press("Tab");
  await expect(dlg.locator(".en-ready")).toBeVisible();
  await dlg.locator("[name=enKind][value=contempt]").check();
  await page.screenshot({ path: info.outputPath("enforce-orders.png") });
  await dlg.getByRole("button", { name: "Draft the motion and proposed order" }).click();
  await page.waitForFunction(() => caseData.drafts && caseData.drafts.length >= 2);
  const d = await page.evaluate(() => ({ motion: caseData.drafts[0], order: caseData.drafts[1] }));
  expect(d.motion.html).toContain("MOTION FOR CONTEMPT AND TO ENFORCE ORDER");
  expect(d.motion.html).toContain("Nothing was produced by the deadline. See Exhibit 2.");
  expect(d.motion.html).toContain("Fed. R. Civ. P. 37(b)(2)(A), (C)");
  expect(d.order.html).toContain("[PROPOSED] ORDER");
  expect(d.order.html).toContain("is found in civil contempt");

  const r = await page.evaluate(async () => {
    const ctx = { caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    const read = await AgentTools.get("enforce_order").run({}, ctx);
    const edit = await AgentTools.get("track_order_violation").run({ title: "Order to pay costs", enteredOn: "2026-04-01", requirements: [{ text: "Pay $250 in costs", dueOn: "2026-04-15" }] }, ctx);
    const log = await AgentTools.get("track_order_violation").run({ order: edit.result.order.id, violation: { requirement: "R1", text: "Not paid", evidence: ["Exhibit 2"] }, draft: "enforce" }, ctx);
    return { orders: read.result.orders.length, ready: read.result.orders[0].status.ready, second: edit.result.order.id, drafted: log.result.drafted,
      deadline: DeadlineRules.list(caseData, { now: "2026-04-10" }).some(e => e.id === "enforce-O2-R1") };
  });
  expect(r).toEqual({ orders: 1, ready: true, second: "O2", drafted: ["Motion to Enforce Order", "Proposed Order (2)"], deadline: true });
});
