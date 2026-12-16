// Online accounts (#460): search a person's username, see hits with how each was read, save one to Research
const { test, expect, openApp } = require("./helpers");

test("search a username, save a hit to Research with the date checked", async ({ page }) => {
  await openApp(page);
  await page.route("**/api/online-accounts", async route => {
    const body = route.request().postDataJSON();
    await route.fulfill({ json: { username: body.username, at: "2026-03-01T12:00:00.000Z", results: [
      { site: "github", name: "GitHub", url: `https://github.com/${body.username}`, status: 200, result: "found", how: "The profile address answered 200; a missing account answers 404." },
      { site: "reddit", name: "Reddit", url: `https://www.reddit.com/user/${body.username}`, status: 404, result: "missing", how: "No account: the profile address answered 404." },
      { site: "instagram", name: "Instagram", url: `https://www.instagram.com/${body.username}/`, status: 0, result: "check", how: "This site shows profiles only when signed in; open the link to check by hand." }
    ] } });
  });
  await page.evaluate(() => {
    startEmptyCase();
    People.add(caseData, { name: "Bob Ray", role: "Party", contact: "@bobbyr" });
    renderAll();
    openPeople();
  });
  await page.locator("dialog[open] [data-accounts]").first().click();
  const oa = page.locator("dialog[open] .oa");
  await expect(oa.locator("#oa-name")).toHaveValue("bobbyr");
  await oa.getByRole("button", { name: "Search" }).click();
  await expect(oa.locator(".oa-results li")).toHaveCount(3);
  await expect(oa.locator(".oa-results li").first()).toContainText("Account found");
  await expect(oa.locator(".oa-results li").first()).toContainText("answered 200");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await oa.getByRole("button", { name: "Save to Research" }).click();
  await expect(oa.locator(".oa-results li").first()).toContainText("In Research");
  const saved = await page.evaluate(() => ({ checks: caseData.people[0].onlineChecks.length, rec: caseData.people[0].records[0] }));
  expect(saved.checks).toBe(1);
  expect(saved.rec.url).toBe("https://github.com/bobbyr");
  expect(saved.rec.summary).toContain("Checked 2026-03-01");
});
