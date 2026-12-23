// Makes docs/screenshots/agent-run.gif: the demo's recorded agent run (modules/demo-agent-run.js) as a short
// animation for the README. It builds the published demo into a temporary folder, opens it, presses Watch the
// agent work and saves what the screen shows while the run plays, then the proof chart with the links it made.
// Run: npm install --no-save playwright gifenc && node "dev tools/agent-run-gif.js" [--offline]
//   --offline   don't fetch the page libraries from their CDNs (the demo case needs none of them)
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(process.env.SCREENSHOT_DIR || path.join(ROOT, "docs", "screenshots"), "agent-run.gif");
const WIDTH = 1100, HEIGHT = 860;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };

function need(name) {
  try { return require(name); }
  catch { console.error(`${name} isn't installed. Run: npm install --no-save playwright gifenc`); process.exit(1); }
}

/** Serves the built site from `dir` on a free port */
function serve(dir) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let file = path.join(dir, decodeURIComponent(req.url.split("?")[0]));
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve({ base: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() }));
  });
}

/**
 * Frames to a GIF: one palette for the whole animation, and after the first frame only the pixels that changed
 * (the rest are see-through), which keeps a mostly still screen small.
 */
function encode(frames, { GIFEncoder, quantize, applyPalette }) {
  // The palette comes from the first, middle and last frames together; index 0 is kept for "unchanged"
  const picks = [frames[0], frames[Math.floor(frames.length / 2)], frames[frames.length - 1]];
  const sample = new Uint8Array(picks.reduce((n, f) => n + f.rgba.length, 0));
  picks.reduce((at, f) => { sample.set(f.rgba, at); return at + f.rgba.length; }, 0);
  const palette = [[255, 0, 255], ...quantize(sample, 255)];
  const colors = palette.slice(1);
  const gif = GIFEncoder();
  let before = null;
  for (const frame of frames) {
    const index = applyPalette(frame.rgba, colors);
    for (let i = 0; i < index.length; i++) index[i] += 1;
    const shown = Uint8Array.from(index);
    if (before) for (let i = 0; i < index.length; i++) if (before[i] === index[i]) shown[i] = 0;
    gif.writeFrame(shown, WIDTH, HEIGHT, { palette: before ? undefined : palette, delay: frame.delay, transparent: Boolean(before), transparentIndex: 0, dispose: 1 });
    before = index;
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

async function main() {
  const { chromium } = need("playwright");
  const gifenc = need("gifenc");
  const { PNG } = need("pngjs");
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "supersuit-gif-"));
  execFileSync(process.execPath, [path.join(__dirname, "build-pages.js"), site], { env: { ...process.env, OPENCASE_BUNDLE: "1" }, stdio: "ignore" });
  const { base, stop } = await serve(site);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
    if (process.argv.includes("--offline")) await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    const page = await context.newPage();
    await page.goto(`${base}/demo/`);
    await page.waitForFunction(() => window.caseStateLoaded === true);
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll(".toast-region").forEach(t => t.remove()));

    const frames = [];
    /** Adds what the screen shows now; a screen that hasn't changed makes the last frame stay longer instead */
    const snap = async (ms = 200) => {
      const png = await page.screenshot();
      const last = frames[frames.length - 1];
      if (last && last.png.equals(png)) { last.delay += ms; return; }
      frames.push({ png, delay: ms });
    };
    await snap(1400);
    await page.locator("#demoAgentRunBtn").hover();
    await snap(700);
    await page.locator("#demoAgentRunBtn").click();
    // Until the run is over (it has started once the recording's first message is in the thread), 90 seconds at most
    const until = Date.now() + 90000;
    while (Date.now() < until && await page.evaluate(() => Boolean(caseChatRun) || (caseData.chatMessages || []).length < 3)) {
      await snap(220);
      await page.waitForTimeout(180);
    }
    await page.waitForTimeout(300);
    await snap(4200);
    // The proof chart, with what the run linked now counted for each element
    await page.evaluate(() => { chatWidgetState.open = false; updateChatWidgetVisibility(); openCaseBoard("chart"); });
    await page.waitForTimeout(900);
    await snap(3600);

    for (const frame of frames) frame.rgba = new Uint8Array(PNG.sync.read(frame.png).data);
    fs.writeFileSync(OUT, encode(frames, gifenc));
    console.log(`docs/screenshots/agent-run.gif (${frames.length} frames, ${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
  } finally {
    await browser.close();
    stop();
    fs.rmSync(site, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
