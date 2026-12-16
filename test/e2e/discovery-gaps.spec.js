// Discovery from the gaps (#576): suggestions for unproven elements, the court's limit, adding one links it to
// the element, the proof chart shows it as asked, the AI drafting path and the agent tool.
const { test, expect, openApp, sse } = require("./helpers");

test("suggest discovery for an unproven element, add it, and see it asked on the proof chart", async ({ page }) => {
  await page.route(/localhost:1234/, route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ suggestions: [
      { element: "Count 1 element 2", kind: "rfa", text: "Admit that Defendant kept the $1,200 deposit after March 31, 2025.", why: "Pins down the amount kept." },
      { element: "Count 1 element 2", kind: "rfp", text: "All bank records showing where the $1,200 deposit was held from March 2025 to today.", why: "" }
    ] }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.jurisdiction = "georgia";
    caseData.counts = [{ id: "cnt1", title: "Breach of contract", text: "Defendant breached the lease.", answer: "", servedBy: "PLAINTIFF" }];
    caseData.timeline = [{ date: "2025-03-03", event: "Defendant signed the lease on March 3, 2025.", status: "Admitted", servedBy: "PLAINTIFF" }];
    caseData.interrogatories = Array.from({ length: 24 }, (_, i) => ({ id: `i${i}`, text: `Interrogatory ${i + 1}`, response: "Answered.", servedBy: "PLAINTIFF" }));
    const proven = CaseBoard.addElement(caseData, "cnt1", "A valid contract existed").element;
    CaseBoard.addElement(caseData, "cnt1", "Defendant failed to return the deposit");
    const fact = CaseBoard.addCard(caseData, "event", CaseBoard.uidOf(caseData.timeline[0], "ev"));
    CaseBoard.connect(caseData, fact.id, CaseBoard.addCard(caseData, "element", proven.id).id, "proves");
    saveCaseState(); renderAll();
  });
  await page.evaluate(() => openDiscoveryGaps());
  const dlg = page.locator("dialog[open] .dg");
  await expect(dlg.locator(".dg-gap")).toHaveCount(1);
  await expect(dlg.locator(".dg-gap h3")).toContainText("Defendant failed to return the deposit");
  await expect(dlg.locator(".dg-limits")).toContainText("1 of 25 left");

  await dlg.getByRole("button", { name: "Suggest from templates" }).click();
  await expect(dlg.locator(".dg-list li")).toHaveCount(3);
  await dlg.getByRole("button", { name: "Draft from the facts with AI" }).click();
  await expect(dlg.locator(".dg-list li")).toHaveCount(5);
  await expect(dlg.locator(".dg-list")).toContainText("Admit that Defendant kept the $1,200 deposit after March 31, 2025.");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // The interrogatory uses the last one the limit allows; a second can't be added
  const rog = dlg.locator(".dg-list li", { hasText: "state every fact" });
  await rog.getByRole("button", { name: "Add to discovery" }).click();
  await expect(dlg.locator(".dg-limits")).toContainText("0 of 25 left");
  expect(await page.evaluate(() => caseData.interrogatories.at(-1).text)).toMatch(/^If you do not admit that Defendant failed to return the deposit/);
  const ai = dlg.locator(".dg-list li", { hasText: "kept the $1,200" });
  await ai.getByRole("button", { name: "Add to discovery" }).click();
  expect(await page.evaluate(() => caseData.timeline.at(-1).event)).toBe("Defendant kept the $1,200 deposit after March 31, 2025.");
  await dlg.locator(".dg-list li", { hasText: "All documents and communications" }).getByRole("button", { name: "Dismiss" }).click();
  await expect(dlg.locator(".dg-list li")).toHaveCount(2);
  await page.keyboard.press("Escape");

  // The proof chart shows the element as asked, waiting for their response
  const row = await page.evaluate(() => CaseBoard.proofChart(caseData)[0].elements[1]);
  expect(row.asked.length).toBe(2);
  expect(CaseBoardAdvice(row)).toBe(true);

  // The agent tool: templates only, nothing new left to suggest
  const r = await page.evaluate(() => AgentTools.get("suggest_discovery_for_gaps").run({ use_ai: false }, { claimEdit: () => null, fail: e => ({ error: e }), inPool: false }));
  expect(r.result.gaps[0].asked.length).toBe(2);
  expect(r.result.suggestions.length).toBe(0);
});

function CaseBoardAdvice(row) { return row.status === "none" && row.asked.length > 0; }
