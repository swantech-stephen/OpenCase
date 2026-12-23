// Paper behind the money (#1403): money lines with no paper, the kept page offered for each, linking it, and Undo
const { test, expect, openApp } = require("./helpers");

test("This year shows how many money lines have a paper; the window offers a kept page and links it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  // The sample has one payment whose paper is kept but not linked (the policy's premium) and one with no paper
  // (cash for hay). Add two receipts scanned in but never tied to the money, and their two hand-typed lines.
  await page.evaluate(() => {
    CaseDocs.add(caseData, { name: "hardware.txt", description: "Hardware store receipt", pages: [{ rawText: "ROWAN HARDWARE\n06/02/2026\nKnotter twine disc   58.20\nTOTAL   58.20\nThank you" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "tires.txt", description: "Tire shop receipt", pages: [{ rawText: "Hill Tire and Lube\n06/19/2026\nOil change, tire rotation\nTotal due $84.00" }] }, "exhibit");
    Payments.add(caseData, [
      { date: "2026-06-02", description: "Knotter twine disc for the baler", amount: 5820, kind: "payment" },
      { date: "2026-06-20", description: "Truck oil change and rotation", amount: 8400, kind: "payment" }]);
    saveCaseState(); renderAll();
  });
  const cites = await page.evaluate(() => PaperTrail.build(caseData, { year: "2026" }).bare.map(b => b.match && b.match.cite));
  expect(cites.filter(Boolean).length).toBe(3);
  expect(cites[0]).toBe("Exhibit 4, Pg 1");   // the declarations page prints the premium
  expect(cites[3]).toBeNull();

  // This year says how many have a paper and opens the window on that year
  await page.evaluate(() => { openYearReview("2026"); });
  const year = page.locator("dialog[open]", { hasText: "This year" });
  await expect(year.locator(".yr-paper")).toContainText("4 of 8 money lines have a paper behind them. 3 could be linked to a page already kept.");
  // The two lines typed in above are the truck's and the baler's costs from the equipment log, so none is left over
  await expect(year.locator(".yr-paper")).not.toContainText("service costs");
  await year.getByRole("button", { name: "See them" }).click();
  const dlg = page.locator("dialog[open]", { hasText: "Paper behind the money" }).last();
  await expect(dlg.locator("#ptYear")).toHaveValue("2026");
  await expect(dlg.locator(".pt-list li")).toHaveCount(4);
  await expect(dlg.locator(".pt-list li").first()).toContainText(/farm policy premium.*Looks like Document 4, Pg 1/s);
  const first = dlg.locator(".pt-list li").nth(1);
  await expect(first).toContainText("Knotter twine disc for the baler");
  await expect(first).toContainText(/Looks like Document \d, Pg 1, Hardware store receipt/);   // a records matter's word
  await expect(first).toContainText("prints the same amount, the same date");
  await expect(dlg.locator(".pt-list li").last()).toContainText("No kept page stands out as its paper");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Link one, then the rest; each is one step in History
  await first.getByRole("button", { name: "Link it" }).click();
  await expect(dlg.locator("[role=status]")).toContainText(/Linked to Document \d, Pg 1/);
  await expect(dlg.locator(".pt-list li")).toHaveCount(3);
  await expect(dlg.locator(".pt-sum")).toContainText("5 of 8");
  expect(await page.evaluate(() => Payments.state(caseData).lines.find(l => l.amount === 5820).cite)).toBe(cites[1]);   // stored as Exhibit N
  // History keeps one step per save, so let the first link be saved before the second
  await page.waitForFunction(() => /linking a paper/.test(document.getElementById("undoBtn").title));
  await page.waitForTimeout(600);
  await dlg.locator(".pt-list li").nth(1).getByRole("button", { name: "Link it" }).click();
  await expect(dlg.locator(".pt-list li")).toHaveCount(2);
  await expect(dlg.getByRole("button", { name: /Link all/ })).toHaveCount(0);
  // A linked page is not offered to another line, and a line that has a paper can't be given another
  expect(await page.evaluate(c => linkPaperToLine(Payments.state(caseData).lines.find(l => l.amount === 5820).id, c).error, cites[2])).toContain("already has a paper");
  await dlg.getByRole("button", { name: "Close" }).click();
  await year.getByRole("button", { name: "Close" }).click();

  // Undo takes the last link back
  await page.waitForTimeout(1500);
  await page.locator("#undoBtn").click();
  await expect.poll(() => page.evaluate(() => PaperTrail.build(caseData, { year: "2026" }).backed)).toBe(5);
  await page.evaluate(() => linkPaperToLine(Payments.state(caseData).lines.find(l => l.amount === 146000).id, "Exhibit 4, Pg 1"));

  // The agent: looks without changing anything, is refused in Ask mode, and links when told to
  const before = await page.evaluate(() => JSON.stringify(caseData.payments));
  const looked = await page.evaluate(async () => AgentTools.get("paper_trail").run({ year: "2026" }, { claimEdit: () => "", fail: e => ({ error: e }) }));
  expect(looked.result).toMatchObject({ lines: 8, withPaper: 6, suggested: 1 });
  expect(looked.result.noPaper[0]).toMatchObject({ description: "Truck oil change and rotation", amount: 84, looksLike: cites[2] });
  const refused = await page.evaluate(async () => AgentTools.get("paper_trail").run({ accept: true }, { claimEdit: () => "Ask mode: nothing is changed.", fail: e => ({ error: e }) }));
  expect(refused.error).toContain("Ask mode");
  expect(await page.evaluate(() => JSON.stringify(caseData.payments))).toBe(before);
  const linked = await page.evaluate(async () => AgentTools.get("paper_trail").run({ year: "2026", accept: true }, { claimEdit: () => "", fail: e => ({ error: e }) }));
  expect(linked.result.linked).toHaveLength(1);
  expect(linked.result.text).toContain("7 of 8 money lines for 2026 have a paper behind them");
  expect(await page.evaluate(async () => (await AgentTools.get("paper_trail").run({ year: "26" }, { fail: e => ({ error: e }) })).error)).toContain("like 2026");
});

test("costs on the equipment log that aren't in Money are listed and added with one button (#1406)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  // The sample's tractor service is in Money; the truck's oil change and the baler's repair are only on the log
  expect(await page.evaluate(() => PaperTrail.unlogged(caseData, { year: "2026" }).map(e => [e.item, e.cost]))).toEqual([["Hay baler", 5820], ["Farm truck", 8400]]);
  const before = await page.evaluate(() => YearReview.build(caseData, { year: "2026" }).totals.out);
  await page.evaluate(() => { openPaperTrail("2026"); });
  const dlg = page.locator("dialog[open]", { hasText: "Paper behind the money" });
  const rows = dlg.locator(".pt-unlogged li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Hay baler");
  await expect(rows.first()).toContainText("$58.20");
  if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 });
  await rows.first().getByRole("button", { name: "Add to Money" }).click();
  await expect(dlg.locator("[role=status]")).toContainText("Added to Money: Hay baler: Replaced the knotter twine disc.");
  await expect(rows).toHaveCount(1);
  // It is a money line now, with no paper yet, and the year's total went up by it
  await expect(dlg.locator(".pt-list:not(.pt-unlogged) li", { hasText: "Hay baler" })).toContainText("No kept page stands out");
  expect(await page.evaluate(() => YearReview.build(caseData, { year: "2026" }).totals.out)).toBe(before + 5820);
  await dlg.getByRole("button", { name: "Close" }).click();

  // The agent sees the other one, is refused in Ask mode, and adds it when told to
  const looked = await page.evaluate(async () => AgentTools.get("paper_trail").run({ year: "2026" }, { claimEdit: () => "", fail: e => ({ error: e }) }));
  expect(looked.result.serviceCostsNotInMoney).toEqual([{ date: "2026-06-20", item: "Farm truck", what: "Oil change and tire rotation.", amount: 84 }]);
  expect(looked.result.text).toContain("On the equipment log but not in Money:");
  const refused = await page.evaluate(async () => AgentTools.get("paper_trail").run({ add_service_costs: true }, { claimEdit: () => "Ask mode: nothing is changed.", fail: e => ({ error: e }) }));
  expect(refused.error).toContain("Ask mode");
  expect(await page.evaluate(() => PaperTrail.unlogged(caseData).length)).toBe(1);
  const added = await page.evaluate(async () => AgentTools.get("paper_trail").run({ year: "2026", add_service_costs: true }, { claimEdit: () => "", fail: e => ({ error: e }) }));
  expect(added.result.added).toHaveLength(1);
  expect(await page.evaluate(() => PaperTrail.unlogged(caseData).length)).toBe(0);
  expect(await page.evaluate(() => YearReview.build(caseData, { year: "2026" }).totals.out)).toBe(before + 5820 + 8400);
});
