// Grant planner plugin (#1064): turned on, it's under Case → More; plan a grant, see the totals and what to fix,
// draft the budget narrative, see the deadline in the list, and the agent tool works on the same plan.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("plan a grant in the grant planner panel and with its agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => openPlugins());
  const gp = page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"]');
  await expect(gp).toContainText("1 panel (grant-planner)");
  await gp.locator('[data-pl="toggle"]').check();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof AgentTools !== "undefined" && AgentTools.has("grant_planner"))).toBe(true);
  await page.evaluate(() => startEmptyCase());

  const item = page.locator('#pluginPanelsMenu [data-plugin-panel="grant-planner"]');
  await expect(item).toHaveCount(1);
  await page.evaluate(() => openGrantPlanner());
  const w = page.locator("dialog[open] .grant-planner");
  await expect(w).toContainText("not financial, tax or legal advice");
  await w.locator('[data-p="title"]').fill("Cold storage");
  await w.locator('[data-p="title"]').dispatchEvent("change");
  await w.getByRole("button", { name: "Add a grant" }).click();
  const g = w.locator(".gp-grant").first();
  await g.locator('[data-g="funder"]').fill("State Dept of Agriculture");
  await g.locator('[data-g="funder"]').dispatchEvent("change");
  await g.locator('[data-g="cap"]').fill("10000");
  await g.locator('[data-g="cap"]').dispatchEvent("change");
  await g.locator('[data-g="deadline"]').fill("2099-03-01");
  await g.locator('[data-g="deadline"]').dispatchEvent("change");
  await g.locator('[data-g="matchType"]').selectOption("percent-total");
  await g.locator('[data-g="match"]').fill("25");
  await g.locator('[data-g="match"]').dispatchEvent("change");
  await g.getByRole("button", { name: "Add a line" }).click();
  const row = g.locator("tr[data-item]").first();
  await row.locator('[data-f="category"]').selectOption("equipment");
  await row.locator('[data-f="description"]').fill("Walk-in cooler");
  await row.locator('[data-f="description"]').dispatchEvent("change");
  await row.locator('[data-f="unitCost"]').fill("12000");
  await row.locator('[data-f="unitCost"]').dispatchEvent("change");
  await expect(g.locator(".gp-totals")).toContainText("Total $12,000.00");
  await expect(g.locator(".gp-flags")).toContainText("over the $10,000.00 cap");
  await expect(g.locator(".gp-flags")).toContainText("short of the $3,000.00 required");
  await g.locator("tr[data-item]").first().locator('[data-f="matchShare"]').fill("3000");
  await g.locator("tr[data-item]").first().locator('[data-f="matchShare"]').dispatchEvent("change");
  await expect(g.locator(".gp-totals")).toContainText("Asked of the funder $9,000.00");
  await expect(g.locator(".gp-flags")).not.toContainText("cap");
  await g.getByRole("button", { name: "Draft: budget narrative" }).click();
  await expect(g.locator(".gp-draft textarea")).toHaveValue(/Walk-in cooler/);
  await page.screenshot({ path: test.info().outputPath("grant-planner.png") });
  await page.locator("dialog[open] .app-dialog-actions").getByRole("button", { name: "Close" }).click();

  const r = await page.evaluate(async () => {
    const due = DeadlineRules.list(caseData).find(e => e.type === "plugin");
    const out = await AgentTools.call("grant_planner", { action: "add_items", items: [{ category: "supplies", description: "Crates", qty: 10, unitCost: 10, why: "Harvest" }] }, { mode: "agent", claimEdit: () => ({}) });
    return { due: due && due.due, title: due && due.title, total: out.result.total };
  });
  expect(r).toEqual({ due: "2099-03-01", title: "Grant application: State Dept of Agriculture", total: 12100 });

  // Turn it back off so other tests start with plugins off
  await page.evaluate(() => openPlugins());
  await page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"] [data-pl="toggle"]').uncheck();
});

const NOTICE = "Specialty Crop Block Grant Program\nRequest for Applications\nApplications must be received by March 3, 2099.\nApplicants may request up to $50,000 per project.\nA 25% match of the total project cost is required.\nIndirect costs are limited to 8% of direct costs.\n";
const QUOTE = "CoolCo Refrigeration\nQuote #4471 valid for 30 days\n1 Walk-in cooler 8x10 $12,400.00 $12,400.00\n1 Installation labor $1,800.00 $1,800.00\nSubtotal $14,200.00\n";

test("grant files: upload the notice and a quote, read them (plain scan, then AI) and accept what they say", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => openPlugins());
  await page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"] [data-pl="toggle"]').check();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof AgentTools !== "undefined" && AgentTools.has("grant_planner"))).toBe(true);
  await page.evaluate(() => { startEmptyCase(); window.aiAvailable = false; GrantPlanner.addGrant(caseData, { funder: "State Dept of Agriculture" }); openGrantPlanner(); });
  const g = page.locator("dialog[open] .grant-planner .gp-grant").first();

  // Without AI: the plain scan finds the deadline, cap, match and indirect rate, each with its page
  await g.locator(".gp-file-input").setInputFiles([{ name: "rfa-2099.txt", mimeType: "text/plain", buffer: Buffer.from(NOTICE) }]);
  const pending = g.locator(".gp-pending");
  await expect(pending).toContainText("a plain scan of the text");
  await expect(pending).toContainText("Cap: $50,000.00");
  await expect(pending).toContainText("Deadline: 2099-03-03");
  await pending.getByRole("button", { name: "Add checked" }).click();
  await expect(g.locator('[data-g="cap"]')).toHaveValue("50000");
  await expect(g.locator('[data-g="deadline"]')).toHaveValue("2099-03-03");
  await expect(g.locator('[data-g="indirectRate"]')).toHaveValue("8");
  await expect(g.locator(".gp-files")).toContainText("rfa-2099.txt");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).some(e => (e.tags || []).includes("Grant")))).toBe(true);

  // A quote: its lines come in with the quote's label; one is unchecked before adding
  await g.locator(".gp-file-input").setInputFiles([{ name: "coolco-quote.txt", mimeType: "text/plain", buffer: Buffer.from(QUOTE) }]);
  await expect(g.locator(".gp-pending")).toContainText("Walk-in cooler 8x10: 1 × $12,400.00");
  await g.locator('.gp-pending input[data-pick="items"]').nth(1).uncheck();
  await g.locator(".gp-pending").getByRole("button", { name: "Add checked lines" }).click();
  await expect(g.locator("tr[data-item]:not(.gp-why-row)")).toHaveCount(1);
  await expect(g.locator('tr[data-item] [data-f="quote"]')).toHaveValue(/Exhibit \d/);

  // With AI: the notice's sections, requirements and scoring too
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "grant_notice") {
      const reply = { funder: "State Dept of Agriculture", program: "Specialty Crop Block Grant", deadline: { date: "2099-03-03", page: 1 }, cap: { amount: 50000, page: 1 }, matchType: "percent-total", match: { value: 25, page: 1 }, indirectRate: { percent: 8, page: 1 },
        eligibility: [{ text: "Farms growing specialty crops in the state", page: 1 }], sections: [{ title: "Project narrative", limit: "500 words", page: 1 }, { title: "Budget justification", limit: "", page: 1 }],
        scoring: [{ criterion: "Benefit to specialty crop growers", points: 40, page: 1 }], allowed: ["Equipment"], unallowed: ["Used equipment"], requirements: [{ text: "Attach a quote for equipment", page: 1 }] };
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
    }
    return route.fallback();
  });
  await page.evaluate(() => { window.aiAvailable = true; });
  await g.locator('.gp-files [data-file]').first().getByRole("button", { name: "Read again" }).click();
  await expect(g.locator(".gp-pending")).toContainText("read by AI");
  await expect(g.locator(".gp-pending")).toContainText("Project narrative");
  await g.locator(".gp-pending").getByRole("button", { name: "Add checked" }).click();
  await expect(g.locator(".gp-sections")).toContainText("Project narrative");
  await expect(g.locator(".gp-reqs")).toContainText("Attach a quote for equipment");
  await expect(g.locator(".gp-score")).toContainText("40 pts");
  await expect(g.locator(".gp-flags")).toContainText("1 of the notice's requirement not checked off");
  await g.locator(".gp-reqs input[data-req-done]").check();
  await expect(g.locator(".gp-flags")).not.toContainText("requirement");
  await g.locator(".gp-sections summary").first().click();
  await g.locator('.gp-sections [data-sec="text"]').first().fill("We will store a week of harvest so less produce spoils before market day.");
  await g.locator('.gp-sections [data-sec="text"]').first().dispatchEvent("change");
  await expect(g.locator('.gp-sections [data-sec="status"]').first()).toHaveValue("drafted");
  await page.screenshot({ path: test.info().outputPath("grant-files.png"), fullPage: false });
  await page.locator("dialog[open] .app-dialog-actions").getByRole("button", { name: "Close" }).click();
  await page.evaluate(() => openPlugins());
  await page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"] [data-pl="toggle"]').uncheck();
});
