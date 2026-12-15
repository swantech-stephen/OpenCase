// Service of papers (#312): missing service is flagged, recording service on us dates their discovery so the
// deadline counts from it, and the proof of service prints from the record
const { test, expect, openApp } = require("./helpers");

test("record service, see what's missing, date their discovery and print a proof of service", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray a/k/a Bobby; Ray Holdings LLC", caseNumber: "25-CV-1" });
    caseData.interrogatories = [{ id: "i1", text: "State your name.", servedBy: "DEFENDANT", status: "Pending", response: "" }];
    renderAll();
    openServiceLog();
  });
  const sl = page.locator("dialog[open] .sl");
  await expect(sl.locator(".sl-gaps")).toContainText("Bob Ray: no service of the complaint");
  await expect(sl.locator(".sl-gaps")).toContainText("Ray Holdings LLC: no service");
  await expect(sl.locator(".sl-gaps")).toContainText("1 of their interrogatories have no service date");

  // We served Bob Ray with the complaint
  const form = sl.locator(".sl-new .sl-form");
  await form.locator("[name=party]").fill("Bob Ray");
  await form.locator("[name=method]").selectOption("personal");
  await form.locator("[name=on]").fill("2026-01-10");
  await form.locator("[name=by]").fill("J. Server");
  await form.locator("[name=where]").fill("12 Elm St");
  await form.getByRole("button", { name: "Record service" }).click();
  await expect(sl.locator(".sl-entry")).toHaveCount(1);
  await expect(sl.locator(".sl-gaps")).not.toContainText("Bob Ray: no service");
  await expect(sl.locator(".sl-gaps")).toContainText("S1: no return of service");

  // They served their interrogatories on us by mail: the request gets its date, and a deadline appears
  await sl.locator(".sl-new summary").click();
  await form.locator("[name=direction]").selectOption("on-us");
  await form.locator("[name=kind]").selectOption("interrogatories");
  await form.locator("[name=party]").fill("Ann Lee");
  await form.locator("[name=method]").selectOption("mail");
  await form.locator("[name=on]").fill("2026-02-02");
  await form.getByRole("button", { name: "Record service" }).click();
  await expect(sl.locator(".sl-entry")).toHaveCount(2);
  expect(await page.evaluate(() => [caseData.interrogatories[0].servedOn, caseData.interrogatories[0].serviceMethod])).toEqual(["2026-02-02", "mail"]);
  expect(await page.evaluate(() => DeadlineRules.list(caseData, { now: "2026-02-03" }).some(d => d.kind === "interrogatories" && d.servedOn === "2026-02-02"))).toBe(true);
  await expect(sl.locator(".sl-gaps")).not.toContainText("interrogatories have no service date");

  // Proof of service for S1
  const [proof] = await Promise.all([page.waitForEvent("popup"), sl.locator(".sl-entry[data-id=S1] .sl-proof").click()]);
  await expect(proof.locator("body")).toContainText("I, J. Server, certify that on January 10, 2026 I served a copy of the Complaint and summons on Bob Ray by handing a copy to the person, at 12 Elm St.");
  await expect(proof.locator("body")).toContainText("Case No. 25-CV-1");
});
