// Ask again (#1244): a disagreement between the readers is asked about alone; the answer settles it only when the
// page has that value by the field's name, and To check says it was asked again. The setting is in AI settings.
const { test, expect, openApp } = require("./helpers");

test("ask again settles a grounded answer, leaves an ungrounded one, and To check notes it", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    CaseDocs.add(caseData, { id: "Exhibit 1", name: "Stub.pdf", pages: [{ rawText: "ACME FARMS PAY STUB\nPay date 03/15/2026\nGross pay 1,265.00\nNet pay 980.00\nYTD 1,250.00\nNet YTD 990.00" }] }, "exhibit");
    const uid = journalExhibitUid(CaseDocs.exhibits(caseData)[0]);
    const s = { id: "S1", exhibitUid: uid, cite: "Exhibit 1, Pg 1", readBy: "model", payDate: "2026-03-15", gross: 125000, net: 98000 };
    ToCheck.setAlt(s, { gross: 126500, net: 99000 }, "text");
    caseData.payStubs = { stubs: [s] };
    window.aiAvailable = true;
    const asked = [];
    // a stand-in model: for gross it picks 1,265.00; for net it picks 990.00, which the page has only on the YTD line
    window.streamFetchJSON = async ({ messages }) => {
      const u = messages[1].content; asked.push(u.split("\n")[0]);
      const want = /Field: Gross pay/.test(u) ? "$1,265.00" : "$990.00";
      return JSON.stringify({ answer: u.includes(`A: ${want}`) ? "A" : "B" });
    };
    const r = await askAgainDisagreements({ kind: "paystub", recordId: "S1" });
    const again = await askAgainDisagreements({ kind: "paystub", recordId: "S1" });
    return { r, again: again.asked, asked, stub: { gross: s.gross, net: s.net, alt: s.alt, readBy: s.readBy, askedAgain: s.askedAgain }, counts: ToCheck.counts(caseData) };
  });
  expect(out.asked).toEqual(["Field: Gross pay", "Field: Net pay"]);
  expect(out.r).toEqual({ asked: 2, settled: [{ id: "paystub:S1:gross", label: "Gross pay", winner: "other" }] });
  expect(out.again).toBe(0);   // each disagreement is asked about once
  expect(out.stub).toEqual({ gross: 126500, net: 98000, alt: { net: 99000 }, readBy: "model", askedAgain: { gross: "other", net: "unsure" } });
  expect(out.counts.disagree).toBe(1);
  expect(out.counts.toCheck).toBe(3);

  await page.evaluate(() => { openToCheck(); });
  const tc = page.locator("dialog[open]").last();
  await expect(tc).toContainText("Net pay: $980.00 or $990.00?");   // still a disagreement
  await expect(tc).toContainText("Gross pay: $1,265.00");
  await expect(tc.getByText(/read by the AI model, asked again/)).toHaveCount(1);
  await tc.getByRole("button", { name: "Check Gross pay: $1,265.00" }).click();
  await expect(tc.locator(".tc-asked")).toContainText("the AI model picked $1,265.00, and the page has it next to “Gross pay”");
  if (process.env.SHOT) await tc.screenshot({ path: process.env.SHOT });
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // the setting: on unless turned off
  const off = await page.evaluate(() => { aiSettings.config = { ...(aiSettings.config || {}), lmstudio: { askAgain: "off" } }; const a = askAgainOn(); aiSettings.config.lmstudio = {}; return [a, askAgainOn()]; });
  expect(off).toEqual([false, true]);
});
