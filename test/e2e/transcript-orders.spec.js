// Transcript orders (#505): order a past hearing's transcript, mark it ordered, add it when it arrives, and quote it
// by page and line
const { test, expect, openApp } = require("./helpers");

test("order a hearing transcript, add it when it arrives and quote it", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.clerkCalendarEvents = [{ type: "Hearing", date: "2026-03-02", time: "09:30", title: "Motion to compel hearing" }];
    caseData.appeal = { noticeFiledOn: "2026-11-06" };
    saveCaseState(); renderAll();
    openTranscriptOrders();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Order a transcript" });
  await expect(dlg.locator(".tro-appeal")).toContainText(/10\(b\)|5-6-42/);
  await dlg.locator(".tro-ideas li", { hasText: "Motion to compel hearing" }).getByRole("button", { name: "Order" }).click();
  const form = dlg.locator(".tro-form");
  await expect(form.locator('[name="what"]')).toHaveValue("Motion to compel hearing");
  await expect(form.locator('[name="date"]')).toHaveValue("2026-03-02");
  await form.locator('[name="reporter"]').fill("County Court Reporting");
  await form.locator('[name="pages"]').fill("40");
  await form.getByRole("button", { name: "Add order" }).click();
  const entry = dlg.locator(".tro-entry", { hasText: "TR1" });
  await expect(entry).toContainText("Not ordered yet");
  await expect(entry).toContainText("$160.00");
  await entry.getByRole("button", { name: "Ordered today" }).click();
  await expect(dlg.locator(".tro-entry", { hasText: "TR1" })).toContainText("expected");
  await expect(dlg.locator(".tro-appeal")).toContainText("TR1");
  await page.screenshot({ path: info.outputPath("transcripts.png") });

  const tool = await page.evaluate(() => AgentTools.get("list_transcript_orders").run({}, {}));
  expect(tool.result.orders[0].reporter).toBe("County Court Reporting");
  expect(tool.result.appeal.hearings[0].order).toBe("TR1");

  const text = "12\n1 THE COURT: We are here on the motion to compel.\n2 MS. ROE: Yes, Your Honor.\n3 THE COURT: The motion is granted.";
  await dlg.locator(".tro-entry", { hasText: "TR1" }).locator(".tro-file").setInputFiles({ name: "hearing-transcript.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
  await page.waitForFunction(() => !!caseData.transcriptOrders[0].receivedOn, null, { timeout: 20_000 });
  const q = await page.evaluate(() => {
    const ex = CaseDocs.exhibits(caseData).find(x => x.deposition && x.deposition.transcriptOrder === "TR1");
    return Depositions.quote(caseData, ex.id, "12:1", "12:3");
  });
  expect(q.cite).toBe("Mar. 2, 2026 Hr'g Tr. 12:1–3");
  await expect(dlg.locator(".tro-entry", { hasText: "TR1" })).toContainText("Received");
});
