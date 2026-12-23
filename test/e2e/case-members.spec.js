// Working together (#131): the owner invites another account as a contributor; it opens the case from Cases shared
// with me, adds and saves, can't delete, shows in Recent changes, then becomes a viewer and goes back to its own case
const { test, expect, openApp, routeExternal, signIn, createUser, collectErrors } = require("./helpers");

test("an invited contributor works in the owner's case, can't delete, and a viewer can't save", async ({ page, browser, admin }) => {
  const addFact = (p, text) => p.evaluate(text => { caseData.timeline.push({ date: "2026-03-01", event: text, status: "Undisputed" }); saveCaseState(); renderAll(); }, text);
  const save = p => p.click("#cloudSaveBtn");
  const menu = async (p, item) => { await p.locator("details.menu summary", { hasText: "File" }).click(); await p.getByRole("button", { name: item }).click(); };

  // The owner's case, saved to the cloud
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await addFact(page, "Owner's fact");
  await save(page);
  await expect(page.locator("body")).toContainText("Saved to the cloud.");
  const ownerEmail = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user.email);

  // Invite a second account as a contributor
  const memberEmail = `e2e-member-${Date.now()}@example.test`;
  await createUser(admin, memberEmail);
  await menu(page, "People with access");
  let dialog = page.locator("dialog[open]");
  await dialog.locator("[name=email]").fill(memberEmail);
  await dialog.locator("[name=role]").selectOption("contributor");
  await dialog.getByRole("button", { name: "Invite" }).click();
  await expect(dialog.locator(".case-access-list")).toContainText(memberEmail);
  await dialog.getByRole("button", { name: "Close" }).click();

  // The member opens it from Cases shared with me
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(other);
  const member = await other.newPage();
  const errors = [];
  collectErrors(member, errors, "member: ");
  await signIn(member, memberEmail);
  await openApp(member);
  await member.evaluate(() => startEmptyCase());
  await addFact(member, "Member's own fact");
  await menu(member, "Cases shared with me");
  await member.locator("dialog[open] .case-access-list li", { hasText: ownerEmail }).getByRole("button", { name: "Open" }).click();
  await member.waitForFunction(() => window.caseStateLoaded === true && window.caseAccess, null, { timeout: 15_000 });
  await expect(member.locator("#caseAccessBanner")).toContainText(`${ownerEmail}'s case as Contributor`);
  await expect(member.locator("#caseAccessBanner")).toContainText(`Also here now: ${ownerEmail}`);
  expect(await member.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Owner's fact"]);

  // Search all my matters reaches matters shared with the member too (#1381), marked with whose they are
  await member.evaluate(() => openCaseFor(0));
  await member.waitForFunction(mine => window.caseStateLoaded === true && window.caseAccess && caseAccess.ownerEmail === mine, memberEmail, { timeout: 15_000 });
  const found = await member.evaluate(async () => {
    const f = await searchOtherMatters("owner's fact");
    return { searched: f.searched, matters: f.matters.map(m => [m.sharedBy, m.total, m.id]) };
  });
  expect(found.searched).toBe(1);
  expect(found.matters).toEqual([[ownerEmail, 1, expect.any(Number)]]);
  await member.evaluate(() => openSearchAllMatters("owner's fact"));
  const hits = member.locator("dialog[open] .search-all-matters");
  await expect(hits.locator(".search-all-shared")).toHaveText(`Shared by ${ownerEmail}`);
  // Picking the result opens the shared matter, with the banner that says whose it is
  await hits.locator(".search-all-hit").first().click();
  await member.waitForFunction(theirs => window.caseStateLoaded === true && window.caseAccess && caseAccess.ownerEmail === theirs, ownerEmail, { timeout: 15_000 });
  await expect(member.locator("#caseAccessBanner")).toContainText(`${ownerEmail}'s case as Contributor`);

  // Adding and saving works; deleting is refused
  await addFact(member, "Member's added fact");
  await save(member);
  await expect(member.locator("body")).toContainText("Saved to the cloud.");
  await member.evaluate(() => { caseData.timeline.splice(0, 1); saveCaseState(); renderAll(); });
  await save(member);
  await expect(member.locator("body")).toContainText("Contributors can't delete. This save removes 1 chronology fact");

  // The owner sees who changed what, and makes the member a viewer
  await menu(page, "People with access");
  dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".case-access-activity li").first()).toContainText(`${memberEmail} added 1 chronology fact`);
  await dialog.locator(`select[aria-label="Role for ${memberEmail}"]`).selectOption("viewer");
  await expect(page.locator("body")).toContainText(`${memberEmail} is now viewer.`);
  await dialog.getByRole("button", { name: "Close" }).click();

  await member.reload();
  await member.waitForFunction(() => window.caseAccess && window.caseAccess.role === "viewer", null, { timeout: 15_000 });
  await expect(member.locator("#caseAccessBanner")).toContainText("as Viewer (changes can't be saved)");
  await expect(member.locator("#cloudSaveBtn")).toBeDisabled();

  // Back to the member's own case, untouched
  await member.locator("#caseAccessBanner").getByRole("button", { name: "Back to my case" }).click();
  await member.waitForFunction(() => window.caseStateLoaded === true && window.caseAccess && window.caseAccess.role === "owner", null, { timeout: 15_000 });
  expect(await member.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Member's own fact"]);
  await expect(member.locator("#caseAccessBanner")).toBeHidden();
  expect(errors.filter(e => !/status of 403/.test(e))).toEqual([]);
  await other.close();
});
