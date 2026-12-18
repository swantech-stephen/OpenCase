// After a discovery order (#644): add the order, mark that they didn't comply, choose sanctions, draft the motion and
// proposed order; the agent tool lists and drafts too.
const { test, expect, openApp } = require("./helpers");

test("record a discovery order, mark non-compliance, and draft the sanctions motion", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.interrogatories = [{ id: "i1", servedBy: "PLAINTIFF", text: "Identify every inspector.", response: "Defendant objects.", status: "Objection", servedOn: "2026-01-05" }];
    caseData.documentRequests = [];
    TimeCosts.add(caseData, { kind: "cost", date: "2026-02-10", amount: "25.50", category: "Copies and printing", description: "Copies of the motion to compel" });
    saveCaseState();
  });
  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^After a discovery order/ }).click();
  const box = page.locator("#discoverySanctionsBox");
  await box.locator("[data-ds-add] input[name=title]").fill("Order granting motion to compel");
  await box.locator("[data-ds-add] input[name=enteredOn]").fill("2026-03-01");
  await box.locator("[data-ds-add] input[name=complyBy]").fill("2026-03-15");
  await box.getByRole("button", { name: "Add the order" }).click();
  const order = box.locator(".ds-order");
  await expect(order).toHaveCount(1);
  await expect(order.locator(".ds-status")).toContainText(/ended Mar 15, 2026|until Mar 15, 2026/);
  await order.locator("[data-ds-field=complied]").selectOption("no");
  await expect(box.locator(".ds-order .ds-status")).toContainText("did not comply");
  await box.locator(".ds-order .ds-requests summary").click();
  await box.locator(".ds-order [data-ds-req]").first().check();
  await box.locator(".ds-order [data-ds-sanction=expenses]").check();
  await box.locator(".ds-order [data-ds-sanction=established]").check();
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  await box.getByRole("button", { name: "Ask for sanctions" }).click();
  const drafts = await page.evaluate(() => caseData.drafts.filter(d => /discovery-sanctions/.test(d.type)).map(d => ({ type: d.type, html: d.html })));
  expect(drafts.map(d => d.type).sort()).toEqual(["discovery-sanctions", "discovery-sanctions-order"]);
  const motion = drafts.find(d => d.type === "discovery-sanctions").html;
  expect(motion).toContain("Interrogatory No. 1");
  expect(motion).toContain("$25.50");
  expect(motion).toMatch(/treat the following matters as established/i);

  const out = await page.evaluate(async () => (await AgentTools.call("draft_discovery_sanctions", {}, {})).result);
  expect(out.orders).toHaveLength(1);
  expect(out.orders[0].complied).toBe("no");
});
