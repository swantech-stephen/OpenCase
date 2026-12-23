// Makes the short animated clips in the README (docs/screenshots/clip-*.gif): a few seconds each of the real app
// doing one thing, with a caption along the bottom. It builds the published demo into a temporary folder, opens a
// sample matter and plays each clip's steps, saving what the screen shows. Nothing here is drawn or staged apart
// from the caption: every frame is the app.
// Run: npm install --no-save playwright gifenc pngjs && node "dev tools/readme-clips.js" [name ...] [--offline] [--list]
//   name        only these clips (see --list); all of them when none is named
//   --offline   don't fetch the page libraries from their CDNs
// To add a clip: an entry in CLIPS with the sample matter it opens and its steps. A step is
//   { say: "caption", do: async page => { ... }, hold: 1800 }   (do and hold are optional; hold is in milliseconds)
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = process.env.SCREENSHOT_DIR || path.join(ROOT, "docs", "screenshots");
const WIDTH = 960, HEIGHT = 640;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };

const closeAll = page => page.evaluate(() => { window.closeCommandPalette?.(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); });
const open = fn => async page => { await closeAll(page); await page.evaluate(f => { window[f.name](...f.args); }, fn); };
const call = (name, ...args) => open({ name, args });

const CLIPS = {
  // A farm's records: what is kept, the month on one page, and what is coming due
  records: {
    matter: "farm",
    alt: "A farm's records in SuperSuit: every area on one screen, the month added up on one page, and the dates coming due",
    steps: [
      { say: "A year of a small farm's records, kept on your own computer", hold: 2200 },
      { say: "Every area on one screen, with what needs a look first", do: call("openRecordsOverview"), hold: 2600 },
      { say: "A month on one page: money, sales, notes, service and dates", do: call("openMonthReview"), hold: 2800 },
      { say: "Permits, registrations and renewals, before they lapse", do: call("openRenewals"), hold: 2600 },
      { say: "Every payment in date order, each with the page it's on", do: call("openPayments"), hold: 2800 }
    ]
  },
  // The same records as a case: facts cited to pages, and what proves each claim
  proof: {
    matter: "piper",
    alt: "A case in SuperSuit: the chronology with each fact cited to its page, the case board connecting claims to proof, and the proof chart",
    steps: [
      { say: "When it becomes a dispute, the records are already the case file", hold: 2200 },
      { say: "A chronology where every fact cites the page that proves it", do: async page => { await closeAll(page); await page.evaluate(() => { toggleSidePanel("left"); toggleSidePanel("right"); setWorkspaceTab("chronology"); (document.querySelector("#timelineList .timeline-item") || document.getElementById("timelineList")).scrollIntoView({ block: "start" }); window.scrollBy(0, -90); }); }, hold: 2800 },
      { say: "The case board: each claim, its elements and what proves them", do: call("openCaseBoard"), hold: 3000 },
      { say: "The proof chart: what is proved, what is disputed, what is missing", do: call("openCaseBoard", "chart"), hold: 3000 }
    ]
  },
  // Find any tool or anything in the case from one box
  search: {
    matter: "piper",
    alt: "The search box in SuperSuit: typing a few letters finds a tool or a place in the case",
    steps: [
      { say: "One box finds any tool, or anything in the case", do: async page => { await closeAll(page); await page.evaluate(() => setWorkspaceTab("overview")); await page.keyboard.press("Control+k"); }, hold: 1500 },
      { say: "One box finds any tool, or anything in the case", do: async page => { await page.keyboard.type("dead", { delay: 60 }); }, hold: 900 },
      { say: "One box finds any tool, or anything in the case", do: async page => { await page.keyboard.type("line", { delay: 60 }); }, hold: 2200 },
      { say: "Deadlines counted from the court's rules, each with its rule", do: call("openDeadlines"), hold: 3000 }
    ]
  }
};

function need(name) {
  try { return require(name); }
  catch { console.error(`${name} isn't installed. Run: npm install --no-save playwright gifenc pngjs`); process.exit(1); }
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

/** Frames to a GIF: one palette for the whole clip, and after the first frame only the pixels that changed */
function encode(frames, { GIFEncoder, quantize, applyPalette }) {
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

/** The caption bar along the bottom of the screen: the one thing in a frame that isn't the app */
const caption = (page, text) => page.evaluate(t => {
  let bar = document.getElementById("readmeClipCaption");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "readmeClipCaption";
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:12px 20px;background:#14263f;color:#fff;font:600 17px/1.3 system-ui,sans-serif;text-align:center;pointer-events:none";
  }
  bar.textContent = t;
  // An open dialog is in the top layer, above the page: the bar goes inside it to stay on top
  (document.querySelector("dialog[open]:last-of-type") || [...document.querySelectorAll("dialog[open]")].pop() || document.body).appendChild(bar);
}, text);

async function record(browser, base, name, clip, offline, libs) {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
  if (offline) await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  const page = await context.newPage();
  await page.goto(`${base}/demo/?case=${clip.matter}`);
  await page.waitForFunction(() => window.caseStateLoaded === true);
  await page.waitForTimeout(900);
  await page.addStyleTag({ content: ".toast-region, #scrollTopBtn { display: none !important; }" });
  const frames = [];
  for (const step of clip.steps) {
    if (step.do) {
      await step.do(page);
      await page.waitForTimeout(700);
      // A window opens with its Close button focused, which can leave it scrolled to the end
      await page.evaluate(() => document.querySelectorAll("dialog[open], dialog[open] *").forEach(el => { if (el.scrollTop) el.scrollTop = 0; }));
    }
    await caption(page, step.say);
    await page.waitForTimeout(150);
    const png = await page.screenshot();
    const last = frames[frames.length - 1];
    if (last && last.png.equals(png)) last.delay += step.hold || 1800;
    else frames.push({ png, delay: step.hold || 1800 });
  }
  await context.close();
  for (const frame of frames) frame.rgba = new Uint8Array(libs.PNG.sync.read(frame.png).data);
  const file = path.join(OUT_DIR, `clip-${name}.gif`);
  fs.writeFileSync(file, encode(frames, libs.gifenc));
  console.log(`docs/screenshots/clip-${name}.gif (${frames.length} frames, ${Math.round(fs.statSync(file).size / 1024)} KB)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--list")) { for (const [name, c] of Object.entries(CLIPS)) console.log(`${name}: ${c.alt}`); return; }
  const names = args.filter(a => !a.startsWith("--"));
  const unknown = names.filter(n => !CLIPS[n]);
  if (unknown.length) { console.error(`No clip named ${unknown.join(", ")}. There are: ${Object.keys(CLIPS).join(", ")}.`); process.exit(1); }
  const { chromium } = need("playwright");
  const libs = { gifenc: need("gifenc"), PNG: need("pngjs").PNG };
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "supersuit-clips-"));
  execFileSync(process.execPath, [path.join(__dirname, "build-pages.js"), site], { env: { ...process.env, OPENCASE_BUNDLE: "1" }, stdio: "ignore" });
  const { base, stop } = await serve(site);
  const browser = await chromium.launch();
  try {
    for (const name of names.length ? names : Object.keys(CLIPS)) await record(browser, base, name, CLIPS[name], args.includes("--offline"), libs);
  } finally {
    await browser.close();
    stop();
    fs.rmSync(site, { recursive: true, force: true });
  }
}

if (require.main === module) main().catch(err => { console.error(err); process.exit(1); });
module.exports = { CLIPS };
