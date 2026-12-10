// Shared cases pick up each other's saves (#201): with nothing unsaved, someone else's save loads by itself;
// with changes on both sides, Merge keeps both, and Save to cloud offers the same merge
const { test, expect, openApp, routeExternal, signIn, createUser, collectErrors } = require("./helpers");

test("an editor's save loads for the owner, and changes on both sides merge", async ({ page, browser, admin }) => {
  const addFact = (p, text) => p.evaluate(text => { caseData.timeline.push({ date: "2026-03-01", event: text, status: "Undisputed" }); saveCaseState(); renderAll(); }, text);
  const facts = p => p.evaluate(() => caseData.timeline.map(t => t.event).sort());
  const save = p => p.click("#cloudSaveBtn");
  // Old "Saved to the cloud." notices can still be showing, so wait for the case itself to be in sync
  const synced = p => expect.poll(() => p.evaluate(() => !hasUnsyncedChanges()), { timeout: 15_000 }).toBe(true);
  const menu = async (p, item) => { await p.locator("details.menu summary", { hasText: "File" }).click(); await p.getByRole("button", { name: item }).click(); };

  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await addFact(page, "First fact");
  await save(page);
  await expect(page.locator("body")).toContainText("Saved to the cloud.");
  const ownerEmail = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user.email);

  const memberEmail = `e2e-sync-${Date.now()}@example.test`;
  await createUser(admin, memberEmail);
  await menu(page, "People with access");
  const dialog = page.locator("dialog[open]");
  await dialog.locator("[name=email]").fill(memberEmail);
  await dialog.locator("[name=role]").selectOption("editor");
  await dialog.getByRole("button", { name: "Invite" }).click();
  await expect(dialog.locator(".case-access-list")).toContainText(memberEmail);
  await dialog.getByRole("button", { name: "Close" }).click();

  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(other);
  const member = await other.newPage();
  const errors = [];
  collectErrors(member, errors, "member: ");
  collectErrors(page, errors, "owner: ");
  await signIn(member, memberEmail);
  await openApp(member);
  await menu(member, "Cases shared with me");
  await member.locator("dialog[open] .case-access-list li", { hasText: ownerEmail }).getByRole("button", { name: "Open" }).click();
  await member.waitForFunction(() => window.caseStateLoaded === true && window.caseAccess && window.cloudVersion, null, { timeout: 15_000 });

  // 1. The member saves; the owner has nothing unsaved, so it loads by itself
  await addFact(member, "Member's fact");
  await save(member);
  await expect(member.locator("body")).toContainText("Saved to the cloud.");
  await page.evaluate(() => caseAccessCheckIn());
  await expect(page.locator("body")).toContainText(`Loaded ${memberEmail}'s changes: added 1 chronology fact`);
  expect(await facts(page)).toEqual(["First fact", "Member's fact"]);

  // 2. Both change things; the member saves first, the owner merges from the banner
  await addFact(page, "Owner's new fact");
  await member.evaluate(() => caseAccessCheckIn());
  await addFact(member, "Member's second fact");
  await save(member);
  await synced(member);
  await page.evaluate(() => caseAccessCheckIn());
  const banner = page.locator("#caseAccessBanner");
  await expect(banner).toContainText(`${memberEmail} saved: added 1 chronology fact`);
  await banner.getByRole("button", { name: "Merge their changes" }).click();
  await expect(page.locator("body")).toContainText("Merged their changes with yours.");
  expect(await facts(page)).toEqual(["First fact", "Member's fact", "Member's second fact", "Owner's new fact"]);
  await save(page);
  await synced(page);

  // 3. The member, with an unsaved change, saves over the newer copy: Merge and save keeps both
  await addFact(member, "Member's third fact");
  await save(member);
  const conflict = member.locator("dialog[open]", { hasText: "The cloud copy is newer" });
  await conflict.getByRole("button", { name: "Merge and save" }).click();
  await expect.poll(() => facts(member)).toEqual(["First fact", "Member's fact", "Member's second fact", "Member's third fact", "Owner's new fact"]);
  await synced(member);

  await page.evaluate(() => caseAccessCheckIn());
  await expect.poll(() => facts(page)).toEqual(["First fact", "Member's fact", "Member's second fact", "Member's third fact", "Owner's new fact"]);
  expect(errors).toEqual([]);
  await other.close();
});
