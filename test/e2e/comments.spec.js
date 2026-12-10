// Comments and @mentions (#202): the owner comments on a chronology fact and @mentions an editor; the editor sees
// it in Actions required, replies and resolves it, and the owner gets the reply
const { test, expect, openApp, routeExternal, signIn, createUser, collectErrors } = require("./helpers");

test("a comment @mentioning someone shows in their Actions required, and they can reply and resolve", async ({ page, browser, admin }) => {
  const menu = async (p, item) => { await p.locator("details.menu summary", { hasText: "File" }).click(); await p.locator("details.menu[open]").getByRole("button", { name: item, exact: true }).click(); };
  const synced = p => expect.poll(() => p.evaluate(() => !hasUnsyncedChanges()), { timeout: 15_000 }).toBe(true);

  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.timeline.push({ date: "2026-03-01", event: "Lease signed", status: "Undisputed" }); saveCaseState(); renderAll(); });
  const memberEmail = `e2e-comment-${Date.now()}@example.test`;
  await createUser(admin, memberEmail);
  await menu(page, "People with access");
  const dialog = page.locator("dialog[open]");
  await dialog.locator("[name=email]").fill(memberEmail);
  await dialog.locator("[name=role]").selectOption("editor");
  await dialog.getByRole("button", { name: "Invite" }).click();
  await expect(dialog.locator(".case-access-list")).toContainText(memberEmail);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.evaluate(() => loadCaseAccess());
  const ownerEmail = await page.evaluate(() => caseAccess.youEmail);

  // The owner comments on the fact, mentioning the member with the picker
  await page.getByRole("button", { name: "Comments on Fact, 2026-03-01" }).click();
  let box = page.locator("dialog[open] .comments");
  await box.locator("#commentNewText").fill("Can you get the certified copy?");
  await box.locator("[data-mention]").selectOption(memberEmail);
  await expect(box.locator("#commentNewText")).toHaveValue(`Can you get the certified copy? @${memberEmail} `);
  await box.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(box.locator(".comment-thread")).toContainText("Can you get the certified copy?");
  await expect(box.locator(".comment-mention")).toHaveText(`@${memberEmail}`);
  await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".btn-comment.has-comments .comment-count")).toHaveText("1");
  await page.click("#cloudSaveBtn");
  await synced(page);

  // The member sees the mention in Actions required, replies and resolves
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
  // Opening the shared case reloads the page: wait for the reloaded page to be showing the owner's case
  await member.waitForFunction(owner => window.caseStateLoaded === true && window.caseAccess && window.caseAccess.youEmail && window.caseAccess.ownerEmail === owner && typeof window.renderAll === "function", ownerEmail, { timeout: 15_000 });
  await member.evaluate(() => renderAll());
  const mentions = member.locator("#actionItemsList .comment-mentions");
  await expect(mentions).toContainText("1 comment mentions you");
  await expect(mentions).toContainText(`Fact, 2026-03-01: ${ownerEmail} Can you get the certified copy?`);
  await mentions.getByRole("button", { name: "Open" }).click();
  box = member.locator("dialog[open] .comments");
  const thread = box.locator(".comment-thread").first();
  await thread.locator("textarea").fill("On it, ordered today.");
  await thread.getByRole("button", { name: "Reply" }).click();
  await expect(box.locator(".comment-thread").first()).toContainText("On it, ordered today.");
  await box.locator(".comment-thread").first().getByRole("button", { name: "Resolve" }).click();
  await expect(box.locator(".comment-thread").first()).toContainText(`Resolved by ${memberEmail}`);
  await member.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
  await expect(mentions).toHaveCount(0);
  await member.click("#cloudSaveBtn");
  await synced(member);

  // The owner picks up the reply; File → Comments lists the resolved thread
  await page.evaluate(() => caseAccessCheckIn());
  await expect.poll(() => page.evaluate(() => caseData.comments[0].messages.length)).toBe(2);
  await menu(page, "Comments");
  const all = page.locator("dialog[open] .comments");
  await expect(all).toContainText("Fact, 2026-03-01 2 messages · resolved");
  await expect(all).toContainText(`${memberEmail}: On it, ordered today.`);
  expect(errors).toEqual([]);
  await other.close();
});
