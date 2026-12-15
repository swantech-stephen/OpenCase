// Import a mailbox: an mbox is read in the browser, the case's people pick the conversation, a subagent names the
// emails about the case, and the ticked ones become exhibits through the .eml path; repeats are skipped and a
// lawyer's email is flagged. The model is a stand-in.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const mail = (from, to, date, subject, id, body, extra = "") =>
  `From x@x ${date}\nFrom: ${from}\nTo: ${to}\nDate: ${date}\nSubject: ${subject}\nMessage-ID: <${id}>\n${extra}Content-Type: text/plain; charset=utf-8\n\n${body}\n`;
const MBOX = [
  mail("Bob Roe <bob@roe.example>", "Ann Lee <ann@example.com>", "Mon, 3 Mar 2025 10:00:00 +0000", "Truck deposit", "a1@x", "Got your $500 deposit for the truck. I'll deliver it Friday."),
  mail("Ann Lee <ann@example.com>", "Bob Roe <bob@roe.example>", "Tue, 4 Mar 2025 10:00:00 +0000", "Re: Truck deposit", "a2@x", "Great, see you Friday.", "In-Reply-To: <a1@x>\n"),
  mail("Dana Cole <dana@colelaw.com>", "Ann Lee <ann@example.com>", "Wed, 5 Mar 2025 10:00:00 +0000", "Your truck matter", "a3@x", "Ann, about Bob Roe and the truck: here is my legal advice."),
  mail("Shop <news@shop.example>", "ann@example.com", "Thu, 6 Mar 2025 10:00:00 +0000", "Sale", "a4@x", "50% off today"),
  mail("Bob Roe <bob@roe.example>", "Ann Lee <ann@example.com>", "Mon, 3 Mar 2025 10:00:00 +0000", "Truck deposit", "a1@x", "Got your $500 deposit for the truck. I'll deliver it Friday.")
].join("\n");

test("import a mailbox: subagents suggest emails, the ticked ones become exhibits, repeats and privilege handled", async ({ page }) => {
  await fakeModel(page);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    if (name !== "mailbox_emails") return route.fallback();
    asked.push(body.messages[1].content);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ relevant: [
      { n: 1, reason: "Bob admits he got the $500 deposit.", strength: "strong" },
      { n: 3, reason: "Mentions Bob Roe and the truck.", strength: "possible" }] }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Lee";
    caseData.caseInfo.defendant = "Bob Roe";
    caseData.people = [{ name: "Bob Roe", role: "Defendant", contact: "bob@roe.example" }, { name: "Dana Cole", role: "Counsel", contact: "dana@colelaw.com" }];
    caseData.timeline = [{ date: "2025-03-03", event: "Ann paid Bob a $500 deposit for the truck." }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });

  await page.evaluate(() => { openMailboxImport(); });
  const pick = page.locator(".app-dialog", { hasText: "Import a mailbox" });
  await pick.locator("[data-files]").setInputFiles({ name: "All mail.mbox", mimeType: "application/mbox", buffer: Buffer.from(MBOX) });
  await pick.getByRole("button", { name: "Read it" }).click();

  const scope = page.locator(".app-dialog", { hasText: "Which conversations" });
  await expect(scope).toContainText("4 emails in 3 conversations (1 repeated copy skipped)");
  // The shop's sale isn't offered; the conversation with Bob is ticked, and so is the lawyer's (it names Bob)
  await expect(scope.locator("[data-thread]")).toHaveCount(2);
  await expect(scope.locator(".mailbox-threads")).toContainText("with Bob Roe");
  await scope.getByRole("button", { name: "Search with AI" }).click();

  const panel = page.locator("#mailboxPanel");
  await expect(panel).toContainText("Done: 1 search");
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("Subject: Truck deposit");
  expect(asked[0]).not.toContain("50% off");
  await expect(panel.locator(".mailbox-item")).toHaveCount(2);
  await expect(panel).toContainText("Bob admits he got the $500 deposit.");
  await expect(panel.locator(".mailbox-privilege")).toContainText("counsel Dana Cole");
  // Strong starts ticked; tick the lawyer's too to see the privilege flag after adding
  await panel.locator(".mailbox-item", { hasText: "Your truck matter" }).locator("input[type=checkbox]").check();
  await panel.getByRole("button", { name: "Add 2 to the case" }).click();
  await expect(page.locator(".toast, .notification, [role=status]").last()).toContainText(/Added 2 emails/);

  const exhibits = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => ({ id: e.id, text: e.pages[0].rawText, src: e.mailboxSource, rel: e.relevance, original: !!(e.pages[0].original && e.pages[0].original.sha256) })));
  expect(exhibits).toHaveLength(2);
  expect(exhibits[0].text).toContain("Subject: Truck deposit");
  expect(exhibits[0].src.mailbox).toBe("All mail.mbox");
  expect(exhibits[0].rel).toBe("Bob admits he got the $500 deposit.");
  expect(exhibits[1].text).toContain("legal advice");
  const flagged = await page.evaluate(() => PrivilegeScreen.unreviewed(caseData, CaseDocs.exhibits(caseData)).length);
  expect(flagged).toBe(1);

  // Adding the same email again is skipped as already in the case
  await page.evaluate(async () => {
    const s = window.mailboxImport;
    const first = await MailboxImport.readEmail(new Uint8Array(await s.files[0].slice(0, s.emails[0].end).arrayBuffer()), { file: s.files[0], start: 0, end: s.emails[0].end });
    s.suggestions.push({ thread: s.order[0], e: first, reason: "", strength: "listed", checked: true });
    await addMailboxPicks();
  });
  await expect(page.locator(".toast, .notification, [role=status]").last()).toContainText("1 was already in the case");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(2);
});

test("import a mailbox without AI lists every email in the ticked conversations, unticked", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.people = [{ name: "Bob Roe", role: "Defendant", contact: "bob@roe.example" }]; normalizeCaseData(); renderAll(); });
  await page.evaluate(() => { openMailboxImport(); });
  const pick = page.locator(".app-dialog", { hasText: "Import a mailbox" });
  await pick.locator("[data-files]").setInputFiles([
    { name: "1.eml", mimeType: "message/rfc822", buffer: Buffer.from(MBOX.split(/\n(?=From x@x)/)[0].replace(/^From x@x[^\n]*\n/, "")) },
    { name: "2.eml", mimeType: "message/rfc822", buffer: Buffer.from(MBOX.split(/\n(?=From x@x)/)[1].replace(/^From x@x[^\n]*\n/, "")) }
  ]);
  await pick.getByRole("button", { name: "Read it" }).click();
  const scope = page.locator(".app-dialog", { hasText: "Which conversations" });
  await expect(scope).toContainText("2 emails in 1 conversation");
  await scope.getByRole("button", { name: "List them, no AI" }).click();
  const panel = page.locator("#mailboxPanel");
  await expect(panel.locator(".mailbox-item")).toHaveCount(2);
  await expect(panel.locator(".mailbox-item input:checked")).toHaveCount(0);
  await panel.getByRole("button", { name: "Tick this conversation" }).click();
  await expect(panel.getByRole("button", { name: "Add 2 to the case" })).toBeEnabled();
});
