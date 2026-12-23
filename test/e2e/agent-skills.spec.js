// The agent's production matches are suggestions the user reviews, and the chat lists everything the agent can do
const { test, expect, openApp, fixture, fakeModel, sse } = require("./helpers");

test("Agent suggests exhibits for their RFPs; the user accepts one and rejects one in Produce evidence", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    const their = text => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending" });
    caseData.documentRequests = [their("Produce all medical records."), their("Produce your tax returns.")];
  });

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  const results = [];
  model.script = (toolResults, body) => {
    body.messages.slice(-2).filter(m => m.role === "tool").forEach(m => results.push(JSON.parse(m.content)));
    if (toolResults === 0) return sse.toolCalls([["suggest_exhibits_for_request", { requestNumber: 1, suggestions: [
      { exhibitId: "Exhibit 1", reason: "The medical report the request asks for" },
      { exhibitId: "Exhibit 2", reason: "Notes that mention the doctor visit" }
    ] }]]);
    if (toolResults === 1) return sse.toolCalls([["get_production_requests", {}]]);
    return sse.text("I suggested Exhibits 1 and 2 for RFP 1. RFP 2 has nothing responsive.");
  };
  await page.fill("#chatInput", "Match the evidence to their requests for production");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Suggested Exhibit 1, Exhibit 2 for RFP 1\s*Review$/]);
  expect(results[1].requests[0].linkedExhibits).toEqual([]);
  expect(results[1].requests[0].suggestedNotYetAccepted.map(s => s.exhibit)).toEqual(["Exhibit 1", "Exhibit 2"]);

  await page.click("#chatMessages .chat-step-link");
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".production-suggestions-bar")).toContainText("The agent suggested 2 exhibits");
  const rfp1 = dialog.locator(".production-request").first();
  await expect(rfp1.locator(".production-count")).toHaveText("none yet · 2 suggested");
  await rfp1.locator("summary").click();
  const rows = rfp1.locator(".production-row.is-suggested");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("The medical report the request asks for");
  await rows.nth(0).locator("input[type=checkbox]").check();
  await rows.nth(1).locator("[data-reject]").click();
  await expect(rfp1.locator(".production-count")).toHaveText("1 document");
  await dialog.getByRole("button", { name: "Save choices" }).click();

  const saved = await page.evaluate(() => {
    const ids = new Map(CaseDocs.exhibits(caseData).map(ex => [ex.uid, ex.id]));
    const r = caseData.documentRequests[0];
    return { linked: (r.producedExhibits || []).map(k => ids.get(k)), rejected: (r.rejectedExhibits || []).map(k => ids.get(k)), pending: r.suggestedExhibits || null };
  });
  expect(saved).toEqual({ linked: ["Exhibit 1"], rejected: ["Exhibit 2"], pending: null });
});

test("The chat lists the agent's skills: chips run one, and a fill-in skill puts its prompt in the box", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.click("#chatLauncher");

  // From Chat mode, "What can the agent do?" opens the full list
  await page.getByRole("button", { name: "What can the agent do?" }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".agent-skills-group h3")).toHaveText(["Review the case", "Discovery", "Producing documents", "Case board", "At trial", "People, depositions and damages"]);
  await dialog.locator(".agent-skill", { hasText: "Ingest a discovery document" }).getByRole("button", { name: "Fill in" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#chatModeToggle [data-chat-mode="agent"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => {
    const el = document.getElementById("chatInput");
    return [el.value, el.value.slice(el.selectionStart, el.selectionEnd), document.activeElement === el];
  })).toEqual(["Ingest [Discovery 1].", "[Discovery 1]", true]);

  // In Agent mode the chips run a skill straight away
  await page.fill("#chatInput", "");
  // (a records matter's chips are drawn too, and hidden on a lawsuit: matter-type.spec.js)
  await expect(page.locator("#agentSkillChips .chat-chip:visible")).toHaveText(["Analyze case", "Check the chronology", "Check against the filings", "Match evidence to their RFPs", "Find contradictions", "Build the case board", "All skills…"]);
  model.script = () => sse.text("Nothing to analyze yet.");
  await page.locator("#agentSkillChips").getByRole("button", { name: "Match evidence to their RFPs" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  await expect(page.locator("#chatMessages .chat-msg").first()).toContainText("suggest the exhibits that answer each request");
});

test("Suggest evidence on one of their RFPs asks the agent about that request, from the list or Produce evidence", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    const their = (text, number) => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending", ...(number ? { number } : {}) });
    caseData.documentRequests = [
      { id: newDiscoveryId(), text: "Our own request.", response: "", servedBy: "PLAINTIFF", status: "Pending" },
      their("Produce all medical records."), their("Produce your tax returns.", 4)
    ];
    setListOrder("documentRequests", "oldest"); // written for the stored order
    renderAll();
  });
  const prompts = [];
  model.script = (toolResults, body) => {
    if (toolResults === 0) {
      prompts.push(body.messages.filter(m => m.role === "user").pop().content);
      const number = /RFP (\d+)/.exec(prompts.at(-1))[1];
      return sse.toolCalls([["suggest_exhibits_for_request", { requestNumber: Number(number), suggestions: [{ exhibitId: "Exhibit 1", pages: [1], reason: "The medical report" }] }]]);
    }
    return sse.text("Suggested Exhibit 1.");
  };

  // Only their requests get the button; ours doesn't
  await expect(page.locator(".btn-suggest-evidence")).toHaveCount(2);
  await page.locator(".btn-suggest-evidence").first().click();
  await page.waitForFunction(() => caseData.documentRequests[1].suggestedExhibits?.length === 1, null, { timeout: 20_000 });
  await page.waitForFunction(() => !window.caseChatRun);
  expect(prompts[0]).toContain('their RFP 1 ("Produce all medical records.")');
  await expect(page.locator("#chatModeToggle [data-chat-mode=agent]")).toHaveAttribute("aria-pressed", "true");

  // From Produce evidence: what's ticked is kept, the dialog closes and the agent gets RFP 4
  await page.evaluate(() => { exportEvidenceZip(); });
  const dialog = page.locator("dialog[open]");
  const rfp4 = dialog.locator(".production-request").nth(1);
  await rfp4.locator("summary").click();
  await rfp4.locator(".production-row input[type=checkbox]").nth(1).check();
  await rfp4.locator("[data-ask-agent]").click();
  await expect(dialog).toHaveCount(0);
  await page.waitForFunction(() => caseData.documentRequests[2].suggestedExhibits?.length === 1, null, { timeout: 20_000 });
  expect(prompts[1]).toContain('their RFP 4 ("Produce your tax returns.")');
  expect(await page.evaluate(() => caseData.documentRequests[2].producedExhibits.length)).toBe(1);

  // The request's row shows what's linked as exhibit tags, and what's still waiting to be reviewed
  await page.waitForFunction(() => !window.caseChatRun);
  await page.evaluate(() => renderAll());
  const rows = page.locator(".timeline-item").filter({ has: page.locator(".btn-suggest-evidence") });
  await expect(rows.nth(0).locator(".request-exhibits")).toHaveText(/1 suggested · review/);
  await expect(rows.nth(1).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 2"]);
  await page.evaluate(() => { ProductionExport.linkExhibits(caseData, 1, [CaseDocs.exhibits(caseData)[0].uid], { pages: { [CaseDocs.exhibits(caseData)[0].uid]: [2] } }); renderAll(); });
  await expect(rows.nth(0).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 1, Pg 2"]);
  await rows.nth(0).locator(".request-exhibits .exhibit-tag").click();
  await expect(page.locator('.exhibit-card[data-ref-index="0"] .page-card[data-ref-page="1"]')).toHaveClass(/action-highlight/);
});

test("Link evidence on one of their RFPs picks its exhibits and pages, and reviews the agent's suggestions, right there", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.documentRequests = [
      { id: "a", text: "Produce all medical records.", response: "", servedBy: "DEFENDANT", status: "Pending" },
      { id: "b", text: "Produce your notes.", response: "", servedBy: "DEFENDANT", status: "Pending" }
    ];
    const [m, n] = CaseDocs.exhibits(caseData).map(ex => ProductionExport.keyOf(ex));
    ProductionExport.suggestExhibits(caseData, 2, [{ key: n, reason: "The notes asked for" }, { key: m, reason: "Mentions notes" }]);
    setListOrder("documentRequests", "oldest"); // written for the stored order
    renderAll();
  });
  const rows = page.locator(".timeline-item").filter({ has: page.locator(".btn-link-evidence") });
  await expect(rows).toHaveCount(2);

  // RFP 1: tick Exhibit 1, page 2 only
  await rows.nth(0).locator(".btn-link-evidence").click();
  let dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("Evidence for RFP 1");
  const ex1 = dialog.locator(".production-row").filter({ hasText: "Exhibit 1" });
  await ex1.locator("input[type=checkbox]").check();
  await ex1.locator("[data-pages]").fill("2");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rows.nth(0).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 1, Pg 2"]);

  // RFP 2: the agent's suggestions come first; accept one, reject the other
  await expect(rows.nth(1).locator(".request-exhibits")).toContainText("2 suggested · review");
  await rows.nth(1).locator(".request-exhibits-review").click();
  dialog = page.locator("dialog[open]");
  const suggested = dialog.locator(".production-row.is-suggested");
  await expect(suggested).toHaveCount(2);
  await suggested.filter({ hasText: "Exhibit 2" }).locator("input[type=checkbox]").check();
  await suggested.filter({ hasText: "Exhibit 1" }).locator("[data-reject]").click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(rows.nth(1).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 2"]);
  await expect(rows.nth(1).locator(".request-exhibits-review")).toHaveCount(0);

  const saved = await page.evaluate(() => {
    const ids = new Map(CaseDocs.exhibits(caseData).map(ex => [ex.uid, ex.id]));
    return caseData.documentRequests.map(r => ({ linked: (r.producedExhibits || []).map(k => ids.get(k)), pages: Object.values(r.producedPages || {}), rejected: (r.rejectedExhibits || []).map(k => ids.get(k)), pending: (r.suggestedExhibits || []).length }));
  });
  expect(saved).toEqual([
    { linked: ["Exhibit 1"], pages: [[2]], rejected: [], pending: 0 },
    { linked: ["Exhibit 2"], pages: [], rejected: ["Exhibit 1"], pending: 0 }
  ]);

  // All of it survives reopening the case, and so does an edit to the request
  await page.evaluate(() => { saveCaseState(); });
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => window.caseData && caseData.documentRequests?.length === 2, null, { timeout: 20_000 });
  const reloaded = page.locator(".timeline-item").filter({ has: page.locator(".btn-link-evidence") });
  await expect(reloaded.nth(0).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 1, Pg 2"]);
  await expect(reloaded.nth(1).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 2"]);
  expect(await page.evaluate(() => caseData.documentRequests[1].rejectedExhibits.length)).toBe(1);
  await reloaded.nth(0).getByRole("button", { name: /^Edit/ }).click();
  await page.fill("#edit-dsc-text", "Produce all medical records from 2025.");
  await page.locator("#edit-dsc-text").locator("xpath=ancestor::div[contains(@class,'timeline-item')]").getByRole("button", { name: "Save", exact: true }).click();
  await expect(reloaded.nth(0).locator(".request-exhibits .exhibit-tag")).toHaveText(["Exhibit 1, Pg 2"]);
});
