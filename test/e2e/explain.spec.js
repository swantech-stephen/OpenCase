// Explain this (issue #283): select legal text, press Explain, read the plain explanation; the deadline's date is
// counted by SuperSuit from the rule the AI read out of the text, and goes on the court calendar
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const ORDER = "ORDER. Plaintiff shall file a response to Defendant's Motion to Compel within fourteen (14) days after service of this Order.";

test("select an order, explain it, enter the service date and add the deadline to the calendar", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "plain_explanation") {
      const reply = {
        plain: "The judge ordered you to answer the other side's motion asking the court to make you hand over discovery.",
        forYou: "If you don't respond in time, the judge may grant their motion without hearing your side.",
        mustDo: ["Write a response to the motion to compel", "File it with the clerk and serve a copy on the other side"],
        terms: [{ term: "Motion to compel", meaning: "A request asking the judge to order someone to answer discovery." }],
        deadline: { kind: "counted", what: "File a response to the motion to compel", date: "2026-01-01", amount: 14, unit: "day", business: false, direction: 1,
          from: "service of this Order", startDate: "", quote: "within fourteen (14) days after service of this Order" }
      };
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
    }
    return route.fallback();
  });
  await page.evaluate(order => {
    window.aiAvailable = true;
    const p = document.createElement("p");
    p.id = "explainSample";
    p.textContent = order;
    [...document.querySelectorAll("#workspace .output-section")].find(el => el.offsetParent).prepend(p);
    // The button only shows for a selection that is on screen, whatever sits above it on the page
    p.scrollIntoView({ block: "center" });
  }, ORDER);

  // A short selection shows nothing; the whole order shows the Explain button
  const select = (start, end) => page.evaluate(([s, e]) => {
    const node = document.getElementById("explainSample").firstChild;
    const range = document.createRange();
    range.setStart(node, s); range.setEnd(node, e);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  }, [start, end]);
  await select(0, 6);
  await expect(page.locator("#explainSelectionBtn")).toBeHidden();
  await select(0, ORDER.length);
  const btn = page.locator("#explainSelectionBtn");
  await expect(btn).toBeVisible();
  // It goes away: on Escape (and stays away for that selection), on a click elsewhere, and on scroll
  await page.keyboard.press("Escape");
  await expect(btn).toBeHidden();
  await page.evaluate(() => document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
  await page.waitForTimeout(200);
  await expect(btn).toBeHidden();
  await select(0, ORDER.length - 1);
  await expect(btn).toBeVisible();
  await page.mouse.click(5, 300);
  await expect(btn).toBeHidden();
  await select(0, ORDER.length);
  await expect(btn).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
  await expect(btn).toBeHidden();
  await select(0, ORDER.length);
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(btn).toBeHidden();

  const dlg = page.locator(".app-dialog", { hasText: "Explain this" });
  await expect(dlg).toContainText("The judge ordered you to answer");
  await expect(dlg).toContainText("may grant their motion");
  await expect(dlg.locator(".explain-terms")).toContainText("Motion to compel");
  const deadline = dlg.locator(".explain-deadline");
  await expect(deadline).toContainText("14 days after service of this Order");
  await expect(deadline.getByRole("button", { name: "Add to calendar" })).toBeDisabled();
  // Served Friday Mar 6, 2026: 14 days is Friday Mar 20 (the AI's own date is ignored)
  await deadline.locator("[data-explain-start]").fill("2026-03-06");
  await deadline.locator("[data-explain-start]").dispatchEvent("change");
  await expect(dlg.locator(".explain-due")).toContainText("Mar 20, 2026");
  if (process.env.EXPLAIN_SHOT) await dlg.screenshot({ path: process.env.EXPLAIN_SHOT });
  await dlg.getByRole("button", { name: "Add to calendar" }).click();
  await expect(dlg.getByRole("button", { name: "Added to the calendar" })).toBeVisible();
  const events = await page.evaluate(() => caseData.clerkCalendarEvents);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ date: "2026-03-20", type: "Deadline", title: "Deadline: File a response to the motion to compel", sourceQuote: "within fourteen (14) days after service of this Order" });
  await dlg.getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(300);
  await expect(btn).toBeHidden(); // the selection it explained doesn't bring it back

  // The agent's tools: the same explanation, counted from the date it's given, and the calendar entry
  const out = await page.evaluate(async order => {
    const ctx = { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) };
    const explained = await AgentTools.get("explain_legal_text").run({ text: order, start_date: "2026-04-01" }, ctx);
    const again = await AgentTools.get("add_court_deadline").run({ what: "File a response to the motion to compel", date: "2026-03-20" }, ctx);
    const added = await AgentTools.get("add_court_deadline").run({ what: "Pretrial order", date: "2026-05-01", quote: "x" }, ctx);
    return { date: explained.result.deadline.date, again: again.result.added, added: added.result.added, n: caseData.clerkCalendarEvents.length };
  }, ORDER);
  expect(out).toEqual({ date: "2026-04-15", again: false, added: true, n: 2 });
});
