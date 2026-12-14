// Motions & trial → Break down their brief (issue #271): each claim in their motion shows Supported /
// Contradicted / Not in the record / Citation problem with the page it was checked against. The model is scripted.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("break down their brief: claims checked against the record by subagents, law without authority flagged, and an outline", async ({ page }) => {
  await fakeModel(page);
  const toolsSeen = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema?.name === "brief_claims") {
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ claims: [
        { quote: "Plaintiff never paid the March invoice.", type: "fact", page: "Their Motion, Pg 1", cites: ["Ex. 4"] },
        { quote: "Plaintiff was given a written warranty.", type: "fact", page: "Their Motion, Pg 1", cites: [] },
        { quote: "Defendant shipped every order before the deadline.", type: "fact", page: "Their Motion, Pg 1", cites: [] }, // not in the brief: dropped
        { quote: "A buyer who does not pay forfeits every warranty.", type: "law", page: "Their Motion, Pg 2", cites: [] }
      ] })) });
    }
    if (!body.tools || !body.tools.some(t => t.function.name === "give_verdict")) return route.fallback();
    toolsSeen.push(body.tools.map(t => t.function.name));
    const invoice = /Their claim[^\n]*March invoice/.test(body.messages[1].content);
    const done = body.messages.filter(m => m.role === "tool").length;
    const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    const steps = [
      call("read_pages", { document: "Bank Statement", pages: [1] }),
      call("give_verdict", invoice
        ? { verdict: "contradicted", page: "Bank Statement, Pg 1", quote: "March 14: payment of $2,400 to Acme Roofing, invoice 1042", note: "The statement shows the March invoice paid." }
        : { verdict: "not_in_record", page: "", quote: "", note: "No warranty in the record." })
    ];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(steps[Math.min(done, 1)]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.documents = [
      { id: "Their Motion", tags: ["discovery"], pages: [
        { rawText: "DEFENDANT'S MOTION FOR SUMMARY JUDGMENT\nPlaintiff never paid the March invoice. See Ex. 4.\nPlaintiff was given a written warranty." },
        { rawText: "A buyer who does not pay forfeits every warranty." }] },
      { id: "Bank Statement", tags: ["discovery"], pages: [{ rawText: "First Bank statement. March 14: payment of $2,400 to Acme Roofing, invoice 1042." }] }
    ];
    normalizeCaseData(); saveCaseState(); renderAll();
    setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
  });

  await page.locator("summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /Break down their brief/ }).click();
  const dlg = page.locator("dialog .brief-breakdown");
  await dlg.locator("[data-doc]").selectOption("Their Motion");
  await dlg.getByRole("button", { name: "Break it down" }).click();
  await expect(dlg.locator(".bb-claim")).toHaveCount(3, { timeout: 15_000 });
  await expect(dlg.getByRole("button", { name: "Copy response outline" })).toBeVisible({ timeout: 15_000 });

  const invoice = dlg.locator(".bb-claim", { hasText: "March invoice" });
  await expect(invoice.locator(".bb-status")).toHaveText("Contradicted by the record");
  await expect(invoice).toContainText("Checked against Bank Statement, Pg 1");
  await expect(dlg.locator(".bb-claim", { hasText: "written warranty" }).locator(".bb-status")).toHaveText("Not in the record");
  await expect(dlg.locator(".bb-claim", { hasText: "forfeits" }).locator(".bb-status")).toHaveText("No authority cited");
  await expect(dlg).not.toContainText("shipped every order");
  expect(toolsSeen[0]).toEqual(["list_documents", "outline_document", "read_pages", "find_in_documents", "give_verdict"]);

  const outline = await page.evaluate(() => BriefBreakdown.outline(caseData.briefBreakdowns[0]));
  expect(outline).toContain("I. Their facts the record contradicts");
  expect(outline).toContain("Bank Statement, Pg 1");
});
