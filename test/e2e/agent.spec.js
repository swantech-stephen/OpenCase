// Chat agent (issue #80), against a scripted fake model: one action shows as a step and changes the case
const { test, expect, openApp, readFixture, fixture, fakeModel, sse } = require("./helpers");

test("Agent mode re-analyzes an exhibit and shows the step", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => toolResults === 0
    ? sse.toolCalls([["reanalyze_exhibit", { exhibitId: "Exhibit 2", pages: [1] }]])
    : sse.text("Done. Exhibit 2 shows the invoice was paid on May 1.");
  await page.fill("#chatInput", "Re-check exhibit 2");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(model.requests.find(r => !r.response_format).tools.map(t => t.function.name)).toContain("reanalyze_exhibit");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Re-analyzed Exhibit 2 \(page 1\)/]);
  await expect(page.locator("#chatMessages")).toContainText("paid on May 1");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].description)).toMatch(/Acme/);
});

test("Agent mode finds a discovery request the rules missed and adds it in its place", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async () => {
    const data = createEmptyCase();
    data.partyRole = "DEFENDANT";
    data.documents = [{ id: "Discovery 1", tags: ["discovery"], sourceFile: "rogs.pdf", pages: [
      { rawText: "PLAINTIFF'S FIRST INTERROGATORIES TO DEFENDANT\nINTERROGATORY NO. 1: Identify every person who mowed the lawn in April 2026." },
      { rawText: "INTERR0GATORY N0 2 - State every date on which you inspected the irrigation system.\nINTERROGATORY NO. 3: Identify each invoice you dispute and why." }
    ] }];
    data.interrogatories = [
      { id: "a", text: "Identify every person who mowed the lawn in April 2026.", response: "", servedBy: "PLAINTIFF", status: "Pending" },
      { id: "c", text: "Identify each invoice you dispute and why.", response: "", servedBy: "PLAINTIFF", status: "Pending" }
    ];
    await idbKeyval.set(caseStorageKey, { caseData: data });
  });
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  const results = [];
  model.script = (toolResults, body) => {
    const last = body.messages[body.messages.length - 1];
    if (last.role === "tool") results.push(JSON.parse(last.content));
    if (toolResults === 0) return sse.toolCalls([["check_discovery_document", { document: "Discovery 1" }]]);
    if (toolResults === 1) return sse.toolCalls([["read_document", { document: "Discovery 1", fromPage: 2 }]]);
    if (toolResults === 2) return sse.toolCalls([["add_discovery_request", { document: "Discovery 1", kind: "interrogatories", number: 2, text: "State every date on which you inspected the irrigation system." }]]);
    return sse.text("Added Interrogatory 2, which the ingest missed.");
  };
  await page.fill("#chatInput", "Find interrogatories that weren't ingested");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(results[0].gaps.interrogatories).toEqual([{ number: 2, pages: [1, 2] }]);
  expect(results[1].text).toContain("irrigation system");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([/^Added Interrogatory 2 from Discovery 1, page 2/]);
  expect(await page.evaluate(() => caseData.interrogatories.map(i => i.id.length > 1 ? "new" : i.id))).toEqual(["a", "new", "c"]);
});

test("Agent mode answers their requests for production and downloads the production", async ({ page }, info) => {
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
    if (toolResults === 0) return sse.toolCalls([["get_production_requests", {}]]);
    if (toolResults === 1) return sse.toolCalls([["set_bates_numbering", { prefix: "SMITH-", digits: 4 }], ["link_exhibits_to_request", { requestNumber: 1, exhibitIds: ["Exhibit 1"] }]]);
    if (toolResults === 3) return sse.toolCalls([["write_production_response", { requestNumber: 1 }], ["write_production_response", { requestNumber: 2, text: "After a diligent search, Plaintiff has no responsive documents." }]]);
    if (toolResults === 5) return sse.toolCalls([["download_production", {}]]);
    return sse.text("RFP 1 is answered with Exhibit 1; RFP 2 has no documents. The zip is downloaded.");
  };
  const download = page.waitForEvent("download");
  await page.fill("#chatInput", "Answer their requests for production and give me the files");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  expect(results[0].requests.map(r => [r.number, r.linkedExhibits.length])).toEqual([[1, 0], [2, 0]]);
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Set Bates numbering to start at SMITH-0001/,
    /^Linked Exhibit 1 to RFP 1/,
    /^Wrote the response to RFP 1: Responsive documents are produced as SMITH-0001 through SMITH-0002 \(Exhibit 1\)\./,
    /^Wrote the response to RFP 2: After a diligent search/,
    /^Downloaded the production: 1 exhibit\. 1 of 2 requests have documents/
  ]);
  const zip = info.outputPath("agent.zip");
  await (await download).saveAs(zip);
  const listing = require("child_process").execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n").sort();
  expect(listing).toEqual(["Production index.csv", "RFP 1 - Medical records/SMITH-0001-0002 Exhibit 1 - medical.pdf", "Responses by request.csv"]);
});

test("Agent mode withholds an exhibit the user named and downloads the privilege log", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => {
    if (toolResults === 0) return sse.toolCalls([["withhold_exhibit", { exhibitId: "Exhibit 2", basis: "Work product", docType: "Notes", author: "Plaintiff", description: "Notes prepared at counsel's request" }]]);
    if (toolResults === 1) return sse.toolCalls([["download_privilege_log", {}]]);
    return sse.text("Exhibit 2 is withheld and logged.");
  };
  const download = page.waitForEvent("download");
  await page.fill("#chatInput", "Withhold exhibit 2 as work product and give me the privilege log");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Withheld Exhibit 2 \(Work product\): Notes prepared at counsel's request/,
    /^Downloaded the privilege log \(1 entry\)/
  ]);
  const csv = require("fs").readFileSync(await (await download).path(), "utf8");
  expect(csv).toContain(",Notes,Plaintiff,,Notes prepared at counsel's request,Work product,");
});

test("Agent mode runs Ingest on a document and suggests responses it found, for the user to review", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async () => {
    const data = createEmptyCase();
    data.partyRole = "PLAINTIFF";
    data.documents = [{ id: "Discovery 1", tags: ["discovery"], sourceFile: "their-rogs.pdf", pages: [
      { rawText: "DEFENDANT'S FIRST INTERROGATORIES TO PLAINTIFF\nINTERROGATORY NO. 1: State all damages you claim.\nINTERROGATORY NO. 2: Identify every witness to the events of April 6, 2026." }
    ] }, { id: "Discovery 2", tags: ["discovery"], sourceFile: "their-rfa-responses.pdf", pages: [
      { rawText: "DEFENDANT'S RESPONSES TO REQUESTS FOR ADMISSION\nREQUEST 1 Admit that you received the demand letter. RESPONSE: Admitted.\nREQUEST 2 Admit that you blew down the straw house. RESPONSE: Denied." }
    ] }];
    data.timeline = [
      { servedBy: "PLAINTIFF", event: "Admit that you received the demand letter.", status: "Pending" },
      { servedBy: "PLAINTIFF", event: "Admit that you blew down the straw house.", status: "Pending" }
    ];
    await idbKeyval.set(caseStorageKey, { caseData: data });
  });
  await openApp(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  const results = [];
  model.script = (toolResults, body) => {
    const last = body.messages[body.messages.length - 1];
    if (last.role === "tool") results.push(JSON.parse(last.content));
    if (toolResults === 0) return sse.toolCalls([["ingest_discovery_document", { document: "Discovery 1" }]]);
    if (toolResults === 1) return sse.toolCalls([["suggest_responses", { kind: "admissions", side: "ours", suggestions: [
      { number: 1, status: "Admitted", response: "Admitted.", source: "Discovery 2, page 1" },
      { number: 2, status: "Denied", response: "Denied.", source: "Discovery 2, page 1" }
    ] }]]);
    return sse.text("Ingested their interrogatories and filled in their responses to our requests for admission.");
  };
  await page.fill("#chatInput", "Ingest their interrogatories and find their responses to our admissions");
  await page.press("#chatInput", "Enter");

  // The Ingest review, as the button shows it
  const ingest = page.locator("dialog.app-dialog", { hasText: "INTERROGATORY" }).or(page.locator("dialog.app-dialog", { hasText: "State all damages" }));
  await ingest.getByRole("button", { name: "Add selected" }).click();
  // Then the suggested responses, with where each came from; untick the second
  const review = page.locator("dialog.app-dialog", { hasText: "Their responses to our requests for admission" });
  await expect(review).toContainText("From Discovery 2, page 1");
  await review.locator('input[data-pick="1"]').uncheck();
  await review.getByRole("button", { name: "Add selected" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(results[0]).toMatchObject({ ok: true, document: "Discovery 1", added: 2 });
  expect(results[1]).toMatchObject({ ok: true, applied: 1, offered: 2 });
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Ingested Discovery 1: added 2 requests/,
    /^Filled in 1 response to our requests for admission/
  ]);
  const state = await page.evaluate(() => ({
    rogs: caseData.interrogatories.map(i => i.text),
    rfas: caseData.timeline.filter(t => t.servedBy === "PLAINTIFF").map(t => [t.status, t.response || ""])
  }));
  expect(state.rogs).toEqual(["State all damages you claim.", "Identify every witness to the events of April 6, 2026."]);
  expect(state.rfas).toEqual([["Admitted", "Admitted."], ["Pending", ""]]);
});

test("the agent looks up and answers requests by the numbers the case shows, on each side", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async () => {
    const data = createEmptyCase();
    data.partyRole = "PLAINTIFF";
    // Our interrogatories and theirs interleaved, one of theirs served as No. 5
    data.interrogatories = [
      { id: "o1", text: "Our first question.", servedBy: "PLAINTIFF", status: "Pending", response: "" },
      { id: "t1", text: "State your name.", servedBy: "DEFENDANT", status: "Pending", response: "" },
      { id: "o2", text: "Our second question.", servedBy: "PLAINTIFF", status: "Pending", response: "" },
      { id: "t5", text: "Identify your witnesses.", servedBy: "DEFENDANT", status: "Pending", response: "", number: 5 }
    ];
    await idbKeyval.set(caseStorageKey, { caseData: data });
  });
  await openApp(page);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  const results = [];
  model.script = (toolResults, body) => {
    const last = body.messages[body.messages.length - 1];
    if (last.role === "tool") results.push(JSON.parse(last.content));
    if (toolResults === 0) return sse.toolCalls([["get_discovery_item", { kind: "interrogatories", side: "theirs", number: 5 }]]);
    if (toolResults === 1) return sse.toolCalls([["suggest_responses", { kind: "interrogatories", side: "theirs", suggestions: [
      { number: 1, status: "Answered", response: "Pat Pig.", source: "Case caption" },
      { number: 5, status: "Answered", response: "Hazel Hedgehog.", source: "Timeline" }
    ] }]]);
    return sse.text("Drafted both.");
  };
  await page.fill("#chatInput", "Answer their interrogatories");
  await page.press("#chatInput", "Enter");
  const review = page.locator("dialog.app-dialog", { hasText: "Suggested responses" });
  await expect(review).toContainText("Identify your witnesses.");
  await review.getByRole("button", { name: "Add selected" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });

  expect(results[0]).toMatchObject({ number: 5, side: "theirs", text: "Identify your witnesses.", needsResponse: true });
  expect(results[1]).toMatchObject({ ok: true, applied: 2, offered: 2 });
  expect(await page.evaluate(() => caseData.interrogatories.map(i => i.response))).toEqual(["", "Pat Pig.", "", "Hazel Hedgehog."]);
});
