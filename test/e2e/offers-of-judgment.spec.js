// Offers of judgment (#504): log their offer → the last day to accept is on the calendar → draft an acceptance;
// a rejected offer compared with the result; the agent tool logs one.
const { test, expect, openApp } = require("./helpers");

test("log an offer of judgment, see its deadline, draft an acceptance and compare a result", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Roe LLC", jurisdiction: "US" };
    caseData.jurisdiction = "US";
    renderAll();
    openOffersOfJudgment();
  });
  const box = page.locator(".ojd");
  const law = await page.evaluate(() => offerOfJudgmentLaw());
  const today = await page.evaluate(() => DiscoveryResponse.todayIso());
  await box.locator('[name="amount"]').fill("5000");
  await box.locator(".ojd-save").click();
  await expect(box.locator(".ojd-head")).toContainText("OJ1 Their offer: $5,000.00");
  const cal = await page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.offerOfJudgment).map(e => ({ date: e.date, title: e.title })));
  expect(cal.length).toBe(law === "US" || law === "GA" ? 1 : 0);
  expect(await page.evaluate(() => Settlement.offers(caseData).map(o => o.terms))).toEqual(["Offer of judgment OJ1"]);
  await page.screenshot({ path: test.info().outputPath("offers.png") });
  await box.locator(".ojd-draft-accept").click();
  const d = await page.evaluate(() => { document.getElementById("pleadingModal")?.close(); return { title: caseData.drafts[0].title, html: caseData.drafts[0].html }; });
  expect(d.title).toBe("Acceptance of Offer of Judgment OJ1");
  expect(d.html).toContain("$5,000.00");
  expect(today).toMatch(/^\d{4}/);

  const out = await page.evaluate(async () => {
    const r = await AgentTools.get("log_offer_of_judgment").run({ from: "us", madeOn: "2026-01-05", amount: "10000", status: "rejected", decidedOn: "2026-01-20" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    saveOfferResult({ amount: "20000" });
    return { id: r.result.offer.id, list: (await AgentTools.get("list_offers_of_judgment").run({})).result.offers };
  });
  expect(out.id).toBe("OJ2");
  expect(out.list.find(o => o.id === "OJ2").status).toBe("rejected");
});
