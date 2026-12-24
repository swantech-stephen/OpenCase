// SuperSuit desktop (issue #284): one install that runs the SuperSuit server on this computer, opens the app in its
// own window, and runs a local AI model with the bundled llama.cpp server on the port SuperSuit already uses for LM
// Studio (1234). Case data lives in the user's app-data folder. If LM Studio (or anything else) already answers on
// that port, it's used and the bundled runner isn't started.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const Runner = require("./runner");
const Updates = require("./updates");

// A copy built under the earlier name kept its data in the "OpenCase" folder: keep using it, so nothing is left behind
const OLD_DATA = path.join(app.getPath("appData"), "OpenCase");
if (!fs.existsSync(path.join(app.getPath("userData"), "desktop.json")) && fs.existsSync(path.join(OLD_DATA, "desktop.json"))) app.setPath("userData", OLD_DATA);
const DATA = app.getPath("userData");
const SETTINGS = path.join(DATA, "desktop.json");
const MODELS_DIR = path.join(DATA, "models");
const RUNNER_DIR = app.isPackaged ? path.join(process.resourcesPath, "runner") : path.join(__dirname, "runner");
let runnerProc = null, mainWindow = null, setupWindow = null, appUrl = "";

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { const w = mainWindow || setupWindow; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

function freePort(start) {
  return new Promise(resolve => {
    const s = net.createServer();
    s.once("error", () => resolve(freePort(start + 1)));
    s.once("listening", () => s.close(() => resolve(start)));
    s.listen(start, "127.0.0.1");
  });
}

function answers(url, timeout = 1500) {
  return new Promise(resolve => {
    const req = http.get(url, { timeout }, res => { res.resume(); resolve(res.statusCode < 500); });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

async function waitFor(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await answers(url)) return true;
    await new Promise(r => setTimeout(r, 300));
  }
  return false;
}

// The server reads ./data relative to the working folder, so it runs from the app-data folder. A saved login
// secret keeps people signed in across restarts.
async function startServer() {
  fs.mkdirSync(DATA, { recursive: true });
  process.chdir(DATA);
  const secretFile = path.join(DATA, "jwt-secret");
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  process.env.JWT_SECRET = fs.readFileSync(secretFile, "utf8").trim();
  process.env.HOST = "127.0.0.1";
  const port = await freePort(13641);
  process.env.PORT = String(port);
  require("./app/server.js");
  appUrl = `http://127.0.0.1:${port}/`;
  if (!await waitFor(appUrl, 20000)) throw new Error("The SuperSuit server didn't start.");
}

function startRunner(model) {
  const server = Runner.findServer(RUNNER_DIR);
  if (!server) return false;
  stopRunner();
  runnerProc = spawn(server, Runner.serverArgs({ model }), { cwd: path.dirname(server), stdio: "ignore", windowsHide: true });
  runnerProc.on("exit", () => { runnerProc = null; });
  return true;
}
function stopRunner() { if (runnerProc) { runnerProc.kill(); runnerProc = null; } }

function openApp() {
  if (setupWindow) { setupWindow.close(); setupWindow = null; }
  if (mainWindow) return mainWindow.focus();
  mainWindow = new BrowserWindow({ width: 1400, height: 900, title: "SuperSuit", show: false });
  // Links to other sites open in the user's browser; the app's own pages (presentation mode) stay in a window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(appUrl)) return { action: "allow" };
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(appUrl);
}

function openSetup() {
  if (setupWindow) return setupWindow.focus();
  setupWindow = new BrowserWindow({ width: 640, height: 600, title: "SuperSuit: set up the AI", resizable: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false } });
  setupWindow.on("closed", () => { setupWindow = null; if (!mainWindow) openApp(); });
  setupWindow.loadFile(path.join(__dirname, "setup.html"));
}

async function useModel(file) {
  const settings = { ...Runner.readSettings(SETTINGS), model: file, mode: "bundled" };
  Runner.writeSettings(SETTINGS, settings);
  if (!startRunner(file)) throw new Error("This build has no model runner. Use LM Studio instead.");
  openApp();
}

ipcMain.handle("setup:info", () => ({ models: Runner.loadModels(__dirname), runner: Boolean(Runner.findServer(RUNNER_DIR)) }));
ipcMain.handle("setup:choose", async () => {
  const out = await dialog.showOpenDialog(setupWindow, { title: "Choose a model", properties: ["openFile"], filters: [{ name: "GGUF model", extensions: ["gguf"] }] });
  if (out.canceled || !out.filePaths[0]) throw new Error("No file chosen.");
  await useModel(out.filePaths[0]);
});
ipcMain.handle("setup:external", () => {
  Runner.writeSettings(SETTINGS, { ...Runner.readSettings(SETTINGS), mode: "external" });
  openApp();
});
ipcMain.handle("setup:download", async (event, id) => {
  const model = Runner.loadModels(__dirname).find(m => m.id === id);
  if (!model) throw new Error("Unknown model.");
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  const dest = path.join(MODELS_DIR, model.file);
  if (!fs.existsSync(dest)) {
    const res = await fetch(model.url);
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}). Check your internet connection and try again.`);
    const total = Number(res.headers.get("content-length")) || 0;
    const part = `${dest}.part`;
    const out = fs.createWriteStream(part);
    let received = 0, last = 0;
    for await (const chunk of res.body) {
      received += chunk.length;
      if (!out.write(chunk)) await new Promise(r => out.once("drain", r));
      if (Date.now() - last > 250) { last = Date.now(); event.sender.send("setup:progress", { received, total }); }
    }
    await new Promise((r, j) => out.end(err => (err ? j(err) : r())));
    fs.renameSync(part, dest);
  }
  await useModel(dest);
});

// Updates (issue #321): from GitHub Releases, in the packaged app only. The person sees the release notes and
// chooses; nothing downloads until they do. Turned off with File → Check for updates automatically.
let updater = null;
function getUpdater() {
  if (updater || !app.isPackaged) return updater;
  try { ({ autoUpdater: updater } = require("electron-updater")); } catch { return null; }
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = true;
  updater.on("update-downloaded", async info => {
    const out = await dialog.showMessageBox(mainWindow || undefined, { type: "info", title: "SuperSuit update",
      message: `SuperSuit ${info.version} is ready to install.`, detail: "Restart now to finish, or it installs the next time you quit.",
      buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1 });
    if (out.response === 0) { stopRunner(); updater.quitAndInstall(); }
  });
  return updater;
}

async function checkForUpdates(manual = false) {
  const u = getUpdater();
  if (!u) {
    if (manual) dialog.showMessageBox({ type: "info", title: "SuperSuit", message: "Updates are checked only in the installed app." });
    return;
  }
  const settings = Runner.readSettings(SETTINGS);
  if (!manual && !Updates.dueForCheck(settings)) return;
  Runner.writeSettings(SETTINGS, { ...settings, lastUpdateCheck: Date.now() });
  let info, available;
  try { const r = await u.checkForUpdates(); info = r?.updateInfo; available = r?.isUpdateAvailable ?? (info?.version !== app.getVersion()); }
  catch (err) {
    if (manual) dialog.showMessageBox({ type: "warning", title: "SuperSuit", message: "Couldn't check for updates.", detail: err.message });
    return;
  }
  const newer = Boolean(info && info.version && available);
  if (!newer || !Updates.shouldOffer(info, settings, { manual })) {
    if (manual) dialog.showMessageBox({ type: "info", title: "SuperSuit", message: `You have the latest version (${app.getVersion()}).` });
    return;
  }
  const offer = Updates.offerMessage(info, app.getVersion());
  const out = await dialog.showMessageBox(mainWindow || undefined, { type: "info", title: "SuperSuit update", ...offer, defaultId: 0, cancelId: 1 });
  if (out.response === 0) u.downloadUpdate().catch(err => dialog.showErrorBox("SuperSuit", `The update didn't download: ${err.message}`));
  if (out.response === 2) Runner.writeSettings(SETTINGS, { ...Runner.readSettings(SETTINGS), skipVersion: info.version });
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: "appMenu" }] : []),
    { label: "File", submenu: [
      { label: "AI model…", click: () => openSetup() },
      { label: "Open data folder", click: () => shell.openPath(DATA) },
      { label: "Check for updates…", click: () => checkForUpdates(true) },
      { label: "Check for updates automatically", type: "checkbox", checked: Runner.readSettings(SETTINGS).updates !== "off",
        click: item => Runner.writeSettings(SETTINGS, { ...Runner.readSettings(SETTINGS), updates: item.checked ? "on" : "off" }) },
      { type: "separator" },
      isMac ? { role: "close" } : { role: "quit" }
    ] },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" }
  ]));
}

app.whenReady().then(async () => {
  buildMenu();
  try { await startServer(); }
  catch (err) { dialog.showErrorBox("SuperSuit", err.message); return app.quit(); }
  const settings = Runner.readSettings(SETTINGS);
  const externalUp = await answers(`http://127.0.0.1:${Runner.RUNNER_PORT}/v1/models`);
  const plan = Runner.plan({ externalUp, settings, serverPath: Runner.findServer(RUNNER_DIR) });
  if (plan === "bundled") startRunner(settings.model);
  if (plan === "setup") openSetup(); else openApp();
  setTimeout(() => checkForUpdates(false), 10000);
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (!mainWindow && !setupWindow && appUrl) openApp(); });
app.on("before-quit", stopRunner);
