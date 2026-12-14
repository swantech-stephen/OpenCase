// Search a phone: pick an iPhone backup, the case's people and dates pick the threads, subagents suggest message
// runs and photos, and what the person ticks is added as exhibits with a custody note. The phone (server routes)
// and the model are stand-ins.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const msgs = Array.from({ length: 8 }, (_, i) => ({ at: `2025-03-01T10:0${i}:00`, sender: i % 2 ? "Bob Roe" : "Ann Lee", text: i === 3 ? "Yes I got your $500 deposit for the truck" : `small talk ${i + 1}`, attachments: [], attachmentIds: [] }));
const SCAN = {
  scanId: "scan1", source: { kind: "iphone", id: "b1", name: "Ann's iPhone", date: "2025-04-01T12:00:00Z" }, note: "",
  conversations: [
    { id: "c1", title: "iMessage: Bob Roe", kind: "iphone", participants: ["Ann Lee", "Bob Roe"], handles: ["+15551234567"], messages: msgs },
    { id: "c2", title: "Texts: Pizza Place", kind: "iphone", participants: ["Ann Lee", "Pizza Place"], handles: ["777"], messages: [{ at: "2025-03-02T10:00:00", sender: "Pizza Place", text: "Your order is ready", attachments: [], attachmentIds: [] }] }
  ],
  media: [
    { id: "m1", name: "IMG_0001.PNG", type: "image/png", size: PNG.length, at: "2025-03-01T10:10:00", source: "camera roll", path: "Media/DCIM/100APPLE/IMG_0001.PNG" },
    { id: "m2", name: "IMG_0002.PNG", type: "image/png", size: PNG.length, at: "2025-03-01T10:11:00", source: "camera roll", path: "Media/DCIM/100APPLE/IMG_0002.PNG" }
  ]
};

test("search a phone: subagents suggest texts and photos, and the ticked ones become exhibits with custody", async ({ page }) => {
  await fakeModel(page);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    if (name === "phone_messages") {
      asked.push(body.messages[1].content);
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ relevant: [{ from: 3, to: 4, reason: "Bob admits he got the $500 deposit for the truck.", strength: "strong" }] }) }]) });
    }
    if (name === "phone_photos") {
      const images = body.messages[1].content.filter(c => c.type === "image_url");
      asked.push(`photos:${images.length}`);
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ photos: [{ number: 2, relevant: true, reason: "Screenshot of the Venmo payment for the deposit.", strength: "possible" }, { number: 1, relevant: false, reason: "A sunset.", strength: "possible" }] }) }]) });
    }
    return route.fallback();
  });
  await page.route(/\/api\/phone\/sources$/, route => route.fulfill({ json: { iphone: [{ id: "b1", name: "Ann's iPhone", date: "2025-04-01T12:00:00Z", ios: "18.2", encrypted: false }], android: { adb: false, devices: [] } } }));
  await page.route(/\/api\/phone\/scan$/, route => route.fulfill({ json: SCAN }));
  await page.route(/\/api\/phone\/scan\/scan1\/media\//, route => route.fulfill({ status: 200, contentType: "image/png", body: PNG }));
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Ann Lee";
    caseData.caseInfo.defendant = 'Bob Roe a/k/a "B-Money"';
    caseData.timeline = [{ date: "2025-03-01", event: "Ann paid Bob a $500 deposit for the truck." }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });

  await page.evaluate(() => { openPhoneSearch(); });
  const pick = page.locator(".app-dialog");
  await expect(pick).toContainText("Ann's iPhone");
  await pick.getByRole("button", { name: "Read the phone" }).click();

  // The thread with the defendant is ticked; the pizza place isn't offered
  const scope = page.locator(".app-dialog", { hasText: "What to search" });
  await expect(scope.locator("[data-thread]")).toHaveCount(1);
  await expect(scope.locator(".phone-search-threads")).toContainText("with Bob Roe");
  await expect(scope.locator("[data-from]")).toHaveValue("2025-01-15");
  await expect(scope).toContainText("2 photos in range");
  await scope.getByRole("button", { name: "Search" }).click();

  const panel = page.locator("#phoneSearchPanel");
  await expect(panel).toContainText("Done: 2 searches", { timeout: 10_000 });
  expect(asked.some(a => /\[4\] 2025-03-01 10:03 Bob Roe: Yes I got your \$500 deposit/.test(a))).toBe(true);
  expect(asked).toContain("photos:2");
  await expect(panel.locator(".phone-search-item")).toContainText("Bob admits he got the $500 deposit");
  await expect(panel.locator(".phone-search-item input")).toBeChecked();              // strong: ticked
  await expect(panel.locator(".phone-search-photo")).toContainText("IMG_0002.PNG");
  await expect(panel.locator(".phone-search-photo input")).not.toBeChecked();         // possible: left for the person
  await panel.locator(".phone-search-photo input").check();
  await panel.getByRole("button", { name: "Add 2 to the case" }).click();
  await expect(panel.getByRole("button", { name: /Add 0/ })).toBeDisabled({ timeout: 15_000 });

  const exhibits = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => ({ id: e.id, pages: e.pages.length, text: e.pages.map(p => p.rawText || "").join(" "), kind: e.messageImport && e.messageImport.kind, phone: e.phoneSource, relevance: e.relevance, original: !!(e.pages[0] && e.pages[0].original), custody: Custody.events(caseData, e).map(x => x.what) })));
  expect(exhibits).toHaveLength(2);
  expect(exhibits[0].text).toContain("Bob Roe: Yes I got your $500 deposit");
  expect(exhibits[0].kind).toBe("iPhone");
  expect(exhibits[0].phone.where).toContain('iPhone backup of "Ann\'s iPhone"');
  expect(exhibits[0].custody).toContain("Taken from a phone (Search a phone)");
  expect(exhibits[1].phone.path).toBe("Media/DCIM/100APPLE/IMG_0002.PNG");
  expect(exhibits[1].relevance).toContain("Venmo payment");
  expect(exhibits[1].original).toBe(true);
});

test("search a phone: the server lists the iPhone backup and reads its texts, contacts and photos", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    const sources = await (await fetch("/api/phone/sources")).json();
    const scan = await (await fetch("/api/phone/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "iphone", id: sources.iphone[0].id, me: "Ann Lee" }) })).json();
    const att = scan.conversations[0].messages[2].attachmentIds[0];
    const file = await fetch(`/api/phone/scan/${scan.scanId}/media/${att}`);
    const other = await fetch(`/api/phone/scan/nope/media/${att}`);
    return { sources, title: scan.conversations[0].title, texts: scan.conversations[0].messages.map(m => `${m.sender}: ${m.text}`), media: scan.media.map(m => `${m.source}:${m.name}`), leaks: JSON.stringify(scan).includes("iphone-backups"), file: await file.text(), other: other.status };
  });
  expect(out.sources.iphone).toEqual([expect.objectContaining({ name: "Ann's iPhone", encrypted: false })]);
  expect(out.sources.iphone[0].path).toBeUndefined();
  expect(out.title).toBe("iMessage: Bob Roe");
  expect(out.texts.slice(0, 2)).toEqual(["Ann Lee: Did you get the money for the truck?", "Bob Roe: I got your deposit."]);
  expect(out.media).toEqual(["message:IMG_0001.JPG", "camera roll:IMG_0002.HEIC"]);
  expect(out.leaks).toBe(false);
  expect(out.file).toBe("jpeg");
  expect(out.other).toBe(404);
});
