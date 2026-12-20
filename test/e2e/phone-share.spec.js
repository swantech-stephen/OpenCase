// Share to SuperSuit (#1136): what the phone's Share button sends (a screenshot plus text with a link) is kept by the
// app's service worker, the app asks for a note and sends it; shared text alone works too; the workspace adds them
// as exhibits with when they were shared and the photo's hash. A share before the app is set up says what to do.
const { test, expect, openApp } = require("./helpers");

test("Share to SuperSuit: a shared screenshot and a shared message reach the case", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const link = await page.evaluate(async () => (await (await fetch("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: "share" }) })).json()).link);
  const url = new URL(`/a/share/${link.token}/`, page.url()).href;

  // Before the app is set up on the phone, a share reaches the server, which says what to do
  const cold = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: "block" });
  const coldPage = await cold.newPage();
  await coldPage.goto(url);
  await coldPage.evaluate(() => { const f = document.createElement("form"); f.method = "POST"; f.action = "share"; f.enctype = "multipart/form-data"; const i = document.createElement("input"); i.name = "text"; i.value = "hi"; f.appendChild(i); document.body.appendChild(f); f.submit(); });
  await expect(coldPage.locator("#shRetry")).toBeVisible();
  await cold.close();

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  const manifest = await phone.evaluate(async () => (await fetch(document.querySelector("link[rel=manifest]").href)).json());
  expect(manifest.share_target).toMatchObject({ method: "POST", enctype: "multipart/form-data" });
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });

  // What Android's Share sheet does: a form post of the shared things to the app's share address
  await phone.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 60; c.height = 120;
    const g = c.getContext("2d"); g.fillStyle = "#cde"; g.fillRect(0, 0, 60, 120);
    const blob = await new Promise(r => c.toBlob(r, "image/png"));
    const f = document.createElement("form"); f.method = "POST"; f.action = "share"; f.enctype = "multipart/form-data";
    const add = (name, value) => { const i = document.createElement("input"); i.name = name; i.value = value; f.appendChild(i); };
    add("title", "Screenshot"); add("text", "He posted this about me https://example.com/post/123");
    const file = document.createElement("input"); file.type = "file"; file.name = "files";
    const dt = new DataTransfer(); dt.items.add(new File([blob], "Screenshot_20261219.png", { type: "image/png" })); file.files = dt.files;
    f.appendChild(file); document.body.appendChild(f); f.submit();
  });
  await expect(phone.locator("#shGot")).toBeVisible();
  await expect(phone.locator("#shFiles li")).toHaveCount(1);
  await expect(phone.locator("#shUrl")).toHaveValue("https://example.com/post/123");
  await expect(phone.locator("#shText")).toHaveValue("He posted this about me");
  await phone.locator("#shNote").fill("His post about me");
  if (process.env.SH_SHOT) await phone.screenshot({ path: process.env.SH_SHOT });
  await phone.locator("#shSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#shGot")).toBeHidden();
  // The kept share is cleared once it's in the outbox, so it isn't offered again
  await phone.reload();
  await expect(phone.locator("#shFiles li")).toHaveCount(0);

  // A message pasted on its own
  await phone.locator("#shText").fill("Text from him on 12/18: I'm changing the locks Friday.");
  await phone.locator("#shSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(2);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  const box = await page.evaluate(() => fetchCompanionInbox());
  expect(box.items.map(i => i.title).sort()).toEqual(["His post about me", "Shared text"]);
  for (const it of box.items) expect(await page.evaluate(id => acceptCompanionItem(id), it.id)).toMatchObject({ added: 1 });
  const exs = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => ({ name: e.name, d: e.userDescription, src: e.companionSource })));
  expect(exs).toHaveLength(2);
  const shot = exs.find(e => /\.png$/.test(e.name));
  expect(shot.d).toContain("Link: https://example.com/post/123");
  expect(shot.src).toMatchObject({ app: "share" });
  expect(shot.src.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(exs.find(e => /\.txt$/.test(e.name)).d).toContain("changing the locks");
  expect((await page.evaluate(() => fetchCompanionInbox())).items).toHaveLength(0);
});
