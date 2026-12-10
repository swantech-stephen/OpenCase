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
  await expect(dialog.locator(".agent-skills-group h3")).toHaveText(["Review the case", "Discovery", "Producing documents", "Case board", "People, depositions and damages"]);
  await dialog.locator(".agent-skill", { hasText: "Ingest a discovery document" }).getByRole("button", { name: "Fill in" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#chatModeToggle [data-chat-mode="agent"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => {
    const el = document.getElementById("chatInput");
    return [el.value, el.value.slice(el.selectionStart, el.selectionEnd), document.activeElement === el];
  })).toEqual(["Ingest [Discovery 1].", "[Discovery 1]", true]);

  // In Agent mode the chips run a skill straight away
  await page.fill("#chatInput", "");
  await expect(page.locator("#agentSkillChips .chat-chip")).toHaveText(["Analyze case", "Check the chronology", "Find missed discovery requests", "Match evidence to their RFPs", "Build the case board", "All skills…"]);
  model.script = () => sse.text("Nothing to analyze yet.");
  await page.locator("#agentSkillChips").getByRole("button", { name: "Match evidence to their RFPs" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  await expect(page.locator("#chatMessages .chat-msg").first()).toContainText("suggest the exhibits that answer each request");
});
