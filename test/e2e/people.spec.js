// People (#126): proposed from the case details, kept or added by hand, where each is mentioned,
// the witness list draft, person cards on the case board and the agent's propose_people
const { test, expect, openApp } = require("./helpers");

test("people: suggest from case details, keep, add a witness, witness list and board card", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openPeople(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "People" });
  await dialog.getByRole("button", { name: "Suggest from case details" }).click();
  const proposed = dialog.locator(".people-row.is-proposed");
  await expect(proposed.first()).toBeVisible();
  const names = await page.evaluate(() => People.list(caseData).map(p => p.name));
  expect(names).toEqual(expect.arrayContaining(["Penelope Porcino", "Ulric Wolfe"]));

  // Keep the defendant; the "where mentioned" line finds him in the chronology (called "Defendant" there)
  const wolfe = dialog.locator(".people-row", { has: page.locator('input[value="Ulric Wolfe"]') });
  await wolfe.getByRole("button", { name: "Keep" }).click();
  await expect(dialog.locator(".people-row:not(.is-proposed)", { has: page.locator('input[value="Ulric Wolfe"]') }).locator(".people-where")).toContainText("chronology facts");

  // Add a witness by hand
  await dialog.getByRole("button", { name: "Add a person" }).click();
  const row = dialog.locator(".people-row:not(.is-proposed)").last(); // new people go above the proposed ones
  await row.locator("input").first().fill("Hazel Hedgehog");
  await row.locator("input").first().dispatchEvent("change");
  await row.locator("select").selectOption("Witness");
  await dialog.getByRole("button", { name: "Make witness list" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.type === "witness-list"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.type === "witness-list").html);
  expect(html).toContain("Hazel Hedgehog");
  expect(html).toContain("Ulric Wolfe");

  // Kept people become case board cards
  const cat = await page.evaluate(() => CaseBoard.catalog(caseData).filter(c => c.type === "person").map(c => c.label));
  expect(cat).toEqual(expect.arrayContaining(["Ulric Wolfe", "Hazel Hedgehog"]));
  expect(cat).not.toContain("Penelope Porcino"); // still only proposed
});

test("agent proposes people the documents name; someone listed already is skipped", async ({ page }) => {
  const { fakeModel, sse } = require("./helpers");
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => { loadSampleMatter("pigs"); People.add(caseData, { name: "Ulric Wolfe", role: "Party" }); });
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = n => n === 0
    ? sse.toolCalls([["propose_people", { people: [
        { name: "Hazel Hedgehog", role: "Witness", whatTheyKnow: "Saw the straw house fall (Exhibit 1)" },
        { name: "Ulric Wolfe", role: "Party" }] }]])
    : sse.text("Proposed Hazel Hedgehog as a witness.");
  await page.fill("#chatInput", "find the witnesses");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Proposed 1 person: Hazel Hedgehog \(witness\)/]);
  const hazel = await page.evaluate(() => People.list(caseData).find(p => p.name === "Hazel Hedgehog"));
  expect(hazel).toMatchObject({ role: "Witness", proposed: true, notes: "Saw the straw house fall (Exhibit 1)" });
  expect(model.requests.find(r => !r.response_format).tools.map(t => t.function.name)).toEqual(expect.arrayContaining(["get_people", "propose_people"]));
});
