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
