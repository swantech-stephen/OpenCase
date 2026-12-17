// Reply to their response (#647): paste their opposition, pick our motion, see each point beside the part of the
// motion it attacks with facts and authorities from the case, answer one, concede one, and draft the reply.
const { test, expect, openApp } = require("./helpers");
const fs = require("fs");
const path = require("path");
const RESPONSE = fs.readFileSync(path.join(__dirname, "../fixtures/reply-brief-response.txt"), "utf8");

test("reply brief: split their points, answer from the record, draft", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData();
    createDraft("motion", "Motion to Compel", "<p>I. Plaintiffs conferred in good faith</p><p>Plaintiffs emailed and called Defendant to confer about the discovery responses before filing. See Uniform Superior Court Rule 6.4(B).</p><p>II. The phone records are relevant</p><p>The phone records show Defendant was at Lot 2 when the house was destroyed. See O.C.G.A. § 9-11-26(b)(1).</p><p>III. The receipts were never produced</p><p>Defendant has not produced receipts for the materials bought at the hardware store.</p>");
    saveCaseState(); renderAll();
    document.querySelector("#pleadingModal")?.close();
  });
  await page.locator("summary", { hasText: /^Motions & trial$/ }).click();
  await page.getByRole("button", { name: /^Reply to their response/ }).click();
  const box = page.locator("#replyBriefBox");
  await box.locator("[data-rb-their]").selectOption("");
  await box.locator("[data-rb-ours]").selectOption({ label: "Motion to Compel" });
  await box.locator("[data-rb-paste]").fill(RESPONSE);
  await box.locator("[data-rb-served]").fill("2026-06-10");
  await box.locator("[data-rb-limit]").fill("10");
  await box.locator("[data-rb-start]").click();
  const points = box.locator(".rb-point");
  await expect(points).toHaveCount(3);
  await expect(points.nth(1).locator("[data-rb-field=section]")).toHaveValue("1");
  await expect(points.nth(1).locator(".rb-cites")).toContainText("Fed. R. Civ. P. 26");
  await expect(box.locator(".rb-due")).toContainText("Jun 24, 2026");
  await points.nth(0).locator("textarea[data-rb-field=answer]").fill("Plaintiffs emailed on May 1 and called on May 2 before filing; Defendant never answered.");
  await points.nth(2).locator("input[data-rb-field=decision][value=concede]").check();
  await expect(points.nth(2)).toHaveClass(/rb-concede/);
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  await box.locator("[data-rb-draft]").click();
  const html = await page.evaluate(() => caseData.drafts.find(d => d.type === "reply-brief").html);
  expect(html).toContain("called on May 2");
  expect(html).toContain("does not contest the point");
  expect(html).toContain("REPLY IN SUPPORT OF MOTION TO COMPEL");

  const out = await page.evaluate(async () => (await AgentTools.call("draft_reply_brief", { reply: "RB1" }, { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) })).result);
  expect(out.points.map(p => p.decision)).toEqual(["answer", "answer", "concede"]);
  expect(out.points[1].attacks).toContain("phone records");
});
