// Scanner's quick scan (#1248): the live camera outlines the paper, snaps it when it holds still, asks for the next
// one, and each paper arrives in SuperSuit as its own scan. The phone's camera is a drawn canvas stream here.
const { test, expect, openApp } = require("./helpers");

// Runs on the phone before its page: getUserMedia hands back a canvas that draws window.__scene
const fakeCamera = () => {
  window.__scene = "empty";
  const c = document.createElement("canvas");
  c.width = 640; c.height = 480;
  const g = c.getContext("2d");
  const papers = {
    a: [[180, 90], [470, 110], [450, 400], [160, 380]],
    b: [[220, 60], [430, 70], [440, 420], [210, 410]]
  };
  setInterval(() => {
    g.fillStyle = "#2b2520"; g.fillRect(0, 0, 640, 480);   // a dark table
    const p = papers[window.__scene];
    if (!p) return;
    g.fillStyle = "#f4f1ea"; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    g.fillStyle = "#222"; g.font = "28px sans-serif"; g.fillText(window.__scene === "a" ? "RECEIPT  $12.40" : "LETTER", p[0][0] + 30, p[0][1] + 60);
  }, 50);
  const stream = c.captureStream(20);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => stream } });
};

test("Quick scan: outlines the paper, snaps it, asks for the next one, each arrives as its own scan", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='scanner'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await phoneCtx.addInitScript(fakeCamera);
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  expect(await phone.evaluate(() => typeof DocEdges.detect)).toBe("function");
  await phone.locator("#scQuickBtn").click();
  await expect(phone.locator("#scQuick")).toBeVisible();
  await phone.locator("#scQKind").selectOption("receipt");
  await expect(phone.locator("#scQHint")).toContainText("Put a paper", { timeout: 10_000 });

  // the first paper: outlined, then snapped on its own
  await phone.evaluate(() => { window.__scene = "a"; });
  await expect(phone.locator("#scQCount")).toHaveText("1 saved", { timeout: 10_000 });
  await expect(phone.locator("#scQHint")).toHaveText("Got it. Put down the next one.");
  if (process.env.QS_SHOT) await phone.screenshot({ path: process.env.QS_SHOT });
  // still there: no second snap
  await phone.waitForTimeout(1500);
  await expect(phone.locator("#scQCount")).toHaveText("1 saved");

  // taken away, then the next paper
  await phone.evaluate(() => { window.__scene = "empty"; });
  await expect(phone.locator("#scQHint")).toContainText("Put a paper", { timeout: 5_000 });
  await phone.evaluate(() => { window.__scene = "b"; });
  await expect(phone.locator("#scQCount")).toHaveText("2 saved", { timeout: 10_000 });
  await expect(phone.locator("#scQStrip img")).toHaveCount(2);

  // the flattened page is the paper's shape (taller than wide), not the camera's frame
  const dims = await phone.evaluate(async () => {
    const img = document.querySelector("#scQStrip img");
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(dims[1]).toBeGreaterThan(dims[0]);

  await phone.locator("#scQDone").click();
  await expect(phone.locator("#scQuick")).toBeHidden();
  await expect(phone.locator("#cpSent li")).toHaveCount(2, { timeout: 15_000 });
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await expect(inbox).toContainText("Receipt, quick scan 1");
  await expect(inbox).toContainText("Receipt, quick scan 2");
});

test("Quick scan: pages of one document go into the page list, then save as one scan", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='scanner'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await phoneCtx.addInitScript(fakeCamera);
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.locator("#scQuickBtn").click();
  await phone.locator("#scQMode").selectOption("pages");
  await expect(phone.locator("#scQCount")).toHaveText("0 pages");
  await phone.evaluate(() => { window.__scene = "a"; });
  await expect(phone.locator("#scQCount")).toHaveText("1 page", { timeout: 10_000 });
  // the shutter takes one by hand, even with the same paper still there
  await phone.locator("#scQSnap").click();
  await expect(phone.locator("#scQCount")).toHaveText("2 pages");
  await phone.locator("#scQDone").click();
  await expect(phone.locator("#scPages li")).toHaveCount(2);
  await expect(phone.locator("#scSave")).toHaveText("Save scan (2 pages)");
  await phone.locator("#scSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1, { timeout: 15_000 });
  await phoneCtx.close();
});
