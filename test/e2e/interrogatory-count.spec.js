// Count interrogatories with subparts (#648): the line on the list, the window with both sides and the objection,
// setting a count and the limit by hand, the warning when adding one past the limit, and the agent tool.
const { test, expect, openApp } = require("./helpers");

async function start(page) {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "plaintiff";
    caseData.interrogatories = [
      { id: "i1", text: "Identify every person who inspected the property.", servedBy: "plaintiff", status: "Pending", response: "" },
      { id: "i2", text: "(a) Identify all insurance policies covering the property; (b) describe every repair made in 2023; (c) explain why the locks were changed.", servedBy: "plaintiff", status: "Pending", response: "" },
      { id: "t1", text: "State your damages.", servedBy: "defendant", status: "Pending", response: "" },
      { id: "t2", text: "Identify your witnesses; and explain the basis for each claim.", servedBy: "defendant", status: "Pending", response: "" }
    ];
    caseData.interrogatoryLimit = 3;
    normalizeCaseData(); saveCaseState(); renderAll();
    setWorkspaceTab("discovery");
  });
}

test("both sides are counted with subparts; their excess gets an objection; a count and the limit can be set", async ({ page }) => {
  await start(page);
  const line = page.locator(".rog-count-line");
  await expect(line).toContainText("Ours 4 of 3 (over), theirs 3 of 3");
  await line.getByRole("button", { name: "Count" }).click();
  const box = page.locator("#interrogatoryCountBox");
  await expect(box.locator(".rogc-side").first()).toContainText("over the limit from No. 2");
  await expect(box.locator(".rogc-item").nth(1)).toContainText("counts as 3");
  await expect(box.locator(".rogc-parts").first()).toContainText("Asks about a separate topic.")
  await expect(box.locator(".rogc-parts").first().locator("li")).toHaveCount(3);
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  await box.locator("#rogcLimit").fill("2");
  await box.locator("#rogcLimit").dispatchEvent("change");
  await expect(box.locator(".rogc-objection pre")).toContainText("Interrogatory No. 2 and each one after it");

  await box.locator(".rogc-item").nth(1).locator("[data-rogc-set]").fill("1");
  await box.locator(".rogc-item").nth(1).locator("[data-rogc-set]").dispatchEvent("change");
  await expect(box.locator(".rogc-item").nth(1)).toContainText("counts as 1 (your count)");
  await expect(box.locator(".rogc-side").first()).toContainText("Ours: 2 of 2");
  await box.locator(".rogc-item").nth(1).getByRole("button", { name: "Use the rule" }).click();
  await expect(box.locator(".rogc-item").nth(1)).toContainText("counts as 3");
});

test("adding one of ours past the limit warns; the agent tool reports totals and what new ones would do", async ({ page }) => {
  await start(page);
  await page.evaluate(() => { caseData.interrogatoryLimit = 6; saveCaseState(); renderAll(); });
  await page.locator("#new-dsc-interrogatories").fill("(a) Identify each tenant; (b) describe every complaint received; (c) explain each eviction.");
  await page.locator("#new-dsc-interrogatories").locator("xpath=ancestor::div[contains(@class,'discovery-add-main')]").getByRole("button", { name: "Add interrogatory" }).click();
  await expect(page.locator(".toast, .notify, [role=alert]").filter({ hasText: "over the limit of 6" }).first()).toBeVisible();
  const r = await page.evaluate(async () => (await AgentTools.call("count_interrogatories", { add: ["State X; and explain why Y."] }, {})).result);
  expect(r.limit).toBe(6);
  expect(r.ours.total).toBe(7);
  expect(r.ifAdded).toMatchObject({ before: 7, after: 9, over: true });
});
