// The cloud copy keeps page images apart from the case (#1340): a save sends each image once, another browser gets
// them all, copies saved the old way still load, and the share link, earlier versions and the TV link show pages.
const { test, expect, openApp, routeExternal, signIn, collectErrors } = require("./helpers");

// Scans that don't compress, 100 KB a page, six pages an exhibit; the last exhibit is a photo
const withScans = async (page, exhibits) => page.evaluate(exhibits => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const rand = n => { const a = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(a.subarray(i, Math.min(n, i + 65536))); let s = ""; for (let i = 0; i < n; i += 8192) s += String.fromCharCode.apply(null, Array.from(a.subarray(i, i + 8192), b => chars.charCodeAt(b & 63))); return s; };
  startEmptyCase();
  caseData.caseInfo.plaintiff = "Harriet Hollis"; caseData.caseInfo.defendant = "Acme Grain Co.";
  caseData.documents = Array.from({ length: exhibits }, (_, e) => ({ id: `Exhibit ${e + 1}`, userDescription: e === exhibits - 1 ? "Photo of the gate" : "A scan", tags: ["Evidence"],
    pages: Array.from({ length: e === exhibits - 1 ? 1 : 6 }, (_, p) => ({ imageBase64: "data:image/jpeg;base64," + rand(100 * 1024), sourceFile: e === exhibits - 1 ? "gate.jpg" : `scan-${e}.pdf`, rawText: `Exhibit ${e + 1} page ${p + 1}` })) }));
  caseData.timeline = [{ date: "2026-03-02", servedBy: "PLAINTIFF", event: "Acme Grain Co. kept the deposit." }];
  normalizeCaseData();
  renderAllNow();
  saveCaseState();
}, exhibits);
const imagesOf = page => page.evaluate(() => CaseDocs.exhibits(caseData).flatMap(e => e.pages.map(p => `${String(p.imageBase64).length}:${CaseHash.contentId(String(p.imageBase64))}`)));
const save = async page => { await page.click("#cloudSaveBtn"); await expect(page.locator(".toast").filter({ hasText: "Saved to the cloud." }).last()).toBeVisible({ timeout: 60_000 }); await page.evaluate(() => document.querySelectorAll(".toast").forEach(t => t.remove())); };
// What the page sends: [path, size of the body]
const watch = page => { const sent = []; page.on("request", r => { if (r.method() === "POST" && /\/api\/case\/(save|images)/.test(r.url())) sent.push([new URL(r.url()).pathname, (r.postData() || "").length]); }); return sent; };

test("a save sends each page image once, and another browser gets the case with every image", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await withScans(page, 21);   // 121 pages, about 12 MB of scans
  const mine = await imagesOf(page);
  expect(mine.length).toBe(121);
  const sent = watch(page);
  await save(page);
  // The images went on their own, a few MB at a time; the case itself is small
  const uploads = sent.filter(([p]) => p === "/api/case/images");
  expect(uploads.length).toBeGreaterThan(1);
  expect(Math.max(...uploads.map(([, n]) => n))).toBeLessThan(8_000_000);
  expect(uploads.reduce((n, [, size]) => n + size, 0)).toBeGreaterThan(12_000_000);
  expect(sent.filter(([p]) => p === "/api/case/save").map(([, n]) => n < 100_000)).toEqual([true]);

  // One fact changes: nothing but the small case is sent, quickly
  sent.length = 0;
  await page.evaluate(() => { caseData.timeline.push({ date: "2026-03-09", servedBy: "PLAINTIFF", event: "Harriet Hollis asked for it back." }); saveCaseState(); renderAll(); });
  const t = Date.now();
  await save(page);
  expect(Date.now() - t).toBeLessThan(3000);
  expect(sent.map(([p]) => p)).toEqual(["/api/case/images/missing", "/api/case/save"]);
  expect(sent.reduce((n, [, size]) => n + size, 0)).toBeLessThan(1_000_000);

  // The cloud holds references, not images
  const stored = await page.evaluate(async () => { const r = await (await fetch("/api/case/load")).json(); return decompressString(r.caseData); });
  expect(stored.length).toBeLessThan(100_000);
  expect(stored).toContain("opencase-image:");
  expect(stored).not.toContain("data:image/jpeg");

  // Another device, same account: no images of its own, so all 121 come from the server
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user.email);
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(other);
  const second = await other.newPage();
  const errors = [];
  collectErrors(second, errors, "second device: ");
  await signIn(second, email);
  await openApp(second);
  expect(await second.evaluate(() => caseData.timeline.length)).toBe(2);
  expect(await imagesOf(second)).toEqual(mine);
  // It adds a page of its own; the first device loads that and has the new image too
  await second.evaluate(() => { CaseDocs.exhibits(caseData)[0].pages.push({ imageBase64: "data:image/jpeg;base64," + "Q".repeat(50_000), rawText: "added on the second device" }); saveCaseState(); renderAll(); });
  await save(second);
  await page.evaluate(async () => { processCaseData(await fetchCloudCasePayload(), "the cloud copy"); });
  expect(await imagesOf(page)).toEqual(await imagesOf(second));
  expect((await imagesOf(page)).length).toBe(122);
  expect(errors).toEqual([]);
  await other.close();
});

test("a cloud copy saved the old way still loads, and is saved the new way next time", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await withScans(page, 3);
  const mine = await imagesOf(page);
  // As it was saved before: the whole case, images inside, in one request
  await page.evaluate(async () => {
    updateCaseHash();
    const r = await fetch("/api/case/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseData: await compressString(JSON.stringify(caseData)), isCompressed: true, force: true }) });
    if (!r.ok) throw new Error(`save ${r.status}`);
  });
  await page.evaluate(async () => { startEmptyCase(); const p = await fetchCloudCasePayload(); if (typeof p !== "string") throw new Error("an old copy should come back as text"); processCaseData(p, "the cloud copy"); markCloudSynced(); });
  expect(await imagesOf(page)).toEqual(mine);
  const sent = watch(page);
  await save(page);
  expect(sent.filter(([p]) => p === "/api/case/images").length).toBeGreaterThan(0);
  const stored = await page.evaluate(async () => { const r = await (await fetch("/api/case/load")).json(); return decompressString(r.caseData); });
  expect(stored).not.toContain("data:image/jpeg");
  // The earlier copy, saved the old way, is still there as a version and loads with its images
  const version = await page.evaluate(async () => {
    const list = (await (await fetch("/api/case/versions")).json()).versions;
    const one = await (await fetch(`/api/case/versions/${list[0].id}`)).json();
    const text = await cloudCaseWithImages(await decompressString(one.caseData));
    return [list.length, typeof text, JSON.parse(text).documents.flatMap(d => d.pages).every(p => /^data:image\/jpeg/.test(p.imageBase64))];
  });
  expect(version).toEqual([1, "string", true]);
});

test("the share link, an earlier cloud version and the TV link come with their page images", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await withScans(page, 3);   // two scans and the photo
  const first = await imagesOf(page);
  await save(page);
  // Exhibit 1 goes, and the case is saved again: the earlier copy still has it
  await page.evaluate(() => { caseData.documents = caseData.documents.filter(d => d.id !== "Exhibit 1"); saveCaseState(); renderAll(); });
  await save(page);
  const now = await imagesOf(page);
  expect(now.length).toBe(first.length - 6);

  // The earlier version, loaded from the cloud versions list's own request
  const earlier = await page.evaluate(async () => {
    const list = (await (await fetch("/api/case/versions")).json()).versions;
    const one = await (await fetch(`/api/case/versions/${list[0].id}`)).json();
    const c = await cloudCaseWithImages(await decompressString(one.caseData));
    return c.documents.flatMap(d => d.pages).map(p => `${String(p.imageBase64).length}:${CaseHash.contentId(String(p.imageBase64))}`);
  });
  expect(earlier).toEqual(first);

  // A read-only share link, opened signed out
  const token = await page.evaluate(async () => (await (await fetch("/api/case/share", { method: "POST" })).json()).token);
  expect(token).toMatch(/^[0-9a-f]{32}$/);
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(ctx);
  const guest = await ctx.newPage();
  const errors = [];
  collectErrors(guest, errors, "share link: ");
  await guest.goto(`/shared/${token}`);
  await guest.waitForFunction(() => window.isSharedReadOnly === true && window.CaseDocs && CaseDocs.exhibits(caseData).length === 2, null, { timeout: 30_000 });
  await guest.waitForFunction(() => CaseDocs.exhibits(caseData).every(e => e.pages.every(p => /^data:image\/jpeg/.test(p.imageBase64 || ""))), null, { timeout: 30_000 });
  expect(await imagesOf(guest)).toEqual(now);
  // Another case's link, or none, gets no images
  expect(await guest.evaluate(async refs => (await fetch(`/api/shared/${"0".repeat(32)}/images`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refs }) })).status, ["opencase-image:x"])).toBe(404);
  expect(await guest.evaluate(async () => (await fetch("/api/case/images/get", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refs: [] }) })).status)).toBe(401);
  expect(errors.filter(e => !/401|404/.test(e))).toEqual([]);
  await ctx.close();

  // The TV link shows the photo itself once Private room is off
  await page.evaluate(() => { localStorage.removeItem("case-channel-prefs"); openCaseChannel(); });
  const tv = page.locator("dialog[open]").last().locator(".cc-tv");
  await tv.getByRole("button", { name: "Play on a TV" }).click();
  const url = (await tv.locator(".ctv-url").textContent()).trim();
  await tv.locator("[data-ctv-opt=privacy]").uncheck();
  await expect(tv.locator(".ctv-private")).toContainText("Private room is off");
  const prog = await page.evaluate(async t => JSON.stringify(await (await fetch(`/api/tv/${t}`)).json()), new URL(url).pathname.split("/").pop());
  expect(prog).toContain("data:image/jpeg;base64,");
  expect(prog).not.toContain("opencase-image:");
});

test("a save that refers to an image the server lacks is refused; the page sends it and saves", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await withScans(page, 2);
  // The server says it has everything, as it would if it had since cleared an image out
  let lied = 0;
  await page.route("**/api/case/images/missing", route => { lied++; return route.fulfill({ status: 200, contentType: "application/json", body: '{"missing":[]}' }); });
  const sent = watch(page);
  const answers = [];
  page.on("response", r => { if (/\/api\/case\/save$/.test(r.url())) answers.push(r.status()); });
  await save(page);
  expect(lied).toBe(1);
  expect(answers).toEqual([409, 200]);
  expect(sent.map(([p]) => p).filter(p => p !== "/api/case/images")).toEqual(["/api/case/images/missing", "/api/case/save", "/api/case/save"]);
  expect(sent.filter(([p]) => p === "/api/case/images").length).toBeGreaterThan(0);
  await page.unroute("**/api/case/images/missing");
  const mine = await imagesOf(page);
  await page.evaluate(async () => { startEmptyCase(); processCaseData(await fetchCloudCasePayload(), "the cloud copy"); });
  expect(await imagesOf(page)).toEqual(mine);

  // Straight to the server, a case that refers to an image that never arrived: refused, and nothing replaced
  const direct = await page.evaluate(async () => {
    const r = await fetch("/api/case/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force: true, caseData: JSON.stringify({ caseInfo: {}, documents: [{ id: "Exhibit 1", pages: [{ imageBase64: "opencase-image:0000000000000000-9" }] }] }) }) });
    return [r.status, (await r.json()).missingImages];
  });
  expect(direct).toEqual([409, ["opencase-image:0000000000000000-9"]]);
  expect(await page.evaluate(async () => { const p = await fetchCloudCasePayload(); return CaseDocs.exhibits(p).length; })).toBe(2);
});
