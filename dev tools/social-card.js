// Makes docs/screenshots/social-card.png (1200 x 630): the picture a link to SuperSuit shows when it is shared.
// It is drawn from the workspace screenshots (a lawsuit, and a farm's records over its corner), so run `npm run screenshots` first if the workspace has changed.
// Run: node "dev tools/social-card.js"
const fs = require("fs");
const path = require("path");

const shots = path.join(__dirname, "..", "docs", "screenshots");
const data = name => `data:image/png;base64,${fs.readFileSync(path.join(shots, name)).toString("base64")}`;
const shot = data("workspace.png"), records = data("records-workspace.png");
const html = `<!DOCTYPE html><html><head><style>
  html, body { margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #1f3a5f; color: #ffffff; font-family: Inter, "Segoe UI", Helvetica, Arial, sans-serif; position: relative; }
  .text { position: absolute; left: 64px; top: 70px; width: 470px; }
  .name { font-size: 34px; font-weight: 700; letter-spacing: -0.01em; }
  h1 { margin: 40px 0 0; font-size: 50px; line-height: 1.08; letter-spacing: -0.02em; }
  p { margin: 26px 0 0; font-size: 25px; line-height: 1.35; color: #d5deea; }
  .tags { position: absolute; left: 64px; bottom: 64px; display: flex; gap: 10px; }
  .tags span { font-size: 19px; padding: 7px 14px; border: 1px solid rgba(255, 255, 255, 0.45); border-radius: 999px; }
  img { position: absolute; left: 590px; top: 64px; width: 900px; border-radius: 12px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45); }
  img.records { left: 700px; top: 330px; width: 640px; }
</style></head><body>
  <div class="text"><div class="name">SuperSuit</div><h1>Your documents, records and cases in one private place.</h1>
  <p>Private record keeping for home, farm, business and court, with an AI agent that runs on your own computer.</p></div>
  <div class="tags"><span>Free</span><span>Open source</span><span>Self-hosted</span></div>
  <img src="${shot}" alt="">
  <img class="records" src="${records}" alt="">
</body></html>`;

(async () => {
  let chromium;
  try { ({ chromium } = require("playwright")); }
  catch { console.error("Playwright isn't installed. Run: npm install --no-save playwright && npx playwright install chromium"); process.exit(1); }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: path.join(shots, "social-card.png") });
  await browser.close();
  console.log("docs/screenshots/social-card.png");
})();
