// Desktop app (issue #284): the model runner helpers and the app copy, without starting Electron
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Runner = require("../desktop/runner");
const Prepare = require("../desktop/prepare");

test("assetPattern picks the llama.cpp release build for each system", () => {
  const names = ["llama-b7000-bin-win-cpu-x64.zip", "llama-b7000-bin-win-cuda-12.4-x64.zip", "llama-b7000-bin-macos-arm64.tar.gz",
    "llama-b7000-bin-ubuntu-x64.tar.gz", "llama-b7000-bin-ubuntu-vulkan-x64.tar.gz"];
  const pick = (p, a) => names.filter(n => Runner.assetPattern(p, a).test(n));
  assert.deepStrictEqual(pick("win32", "x64"), ["llama-b7000-bin-win-cpu-x64.zip"]);
  assert.deepStrictEqual(pick("darwin", "arm64"), ["llama-b7000-bin-macos-arm64.tar.gz"]);
  assert.deepStrictEqual(pick("linux", "x64"), ["llama-b7000-bin-ubuntu-x64.tar.gz"]);
});

test("findServer finds llama-server wherever the archive put it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-"));
  assert.strictEqual(Runner.findServer(dir, "linux"), null);
  fs.mkdirSync(path.join(dir, "build", "bin"), { recursive: true });
  fs.writeFileSync(path.join(dir, "build", "bin", "llama-server"), "");
  assert.strictEqual(Runner.findServer(dir, "linux"), path.join(dir, "build", "bin", "llama-server"));
  assert.strictEqual(Runner.findServer(dir, "win32"), null);
  assert.strictEqual(Runner.findServer(path.join(dir, "missing"), "linux"), null);
});

test("serverArgs listens on loopback on LM Studio's port", () => {
  const args = Runner.serverArgs({ model: "/m.gguf" });
  assert.deepStrictEqual(args.slice(0, 6), ["-m", "/m.gguf", "--host", "127.0.0.1", "--port", "1234"]);
});

test("plan: a running LM Studio wins, then a saved model, otherwise setup", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
  const model = path.join(dir, "m.gguf"); fs.writeFileSync(model, "");
  assert.strictEqual(Runner.plan({ externalUp: true, settings: {}, serverPath: null }), "external");
  assert.strictEqual(Runner.plan({ externalUp: false, settings: { mode: "external" }, serverPath: null }), "external");
  assert.strictEqual(Runner.plan({ externalUp: false, settings: { model }, serverPath: "/x" }), "bundled");
  assert.strictEqual(Runner.plan({ externalUp: false, settings: { model }, serverPath: null }), "setup");
  assert.strictEqual(Runner.plan({ externalUp: false, settings: { model: path.join(dir, "gone.gguf") }, serverPath: "/x" }), "setup");
  const file = path.join(dir, "s", "desktop.json");
  Runner.writeSettings(file, { mode: "external" });
  assert.deepStrictEqual(Runner.readSettings(file), { mode: "external" });
  assert.deepStrictEqual(Runner.readSettings(path.join(dir, "none.json")), {});
});

test("starter models are well formed", () => {
  const models = Runner.loadModels(path.join(__dirname, "..", "desktop"));
  assert.ok(models.length >= 1);
  for (const m of models) {
    assert.ok(m.id && m.name && /\.gguf$/.test(m.file), m.id);
    assert.match(m.url, /^https:\/\/huggingface\.co\/.+\.gguf$/);
  }
});

test("the desktop app's dependencies cover the server's, and every copied file exists", () => {
  const root = path.join(__dirname, "..");
  const want = Object.keys(require(path.join(root, "package.json")).dependencies || {});
  const have = require(path.join(root, "desktop", "package.json")).dependencies || {};
  assert.deepStrictEqual(want.filter(d => !have[d]), []);
  for (const f of Prepare.FILES) assert.ok(fs.existsSync(path.join(root, f)), f);
  for (const d of Prepare.DIRS) assert.ok(fs.existsSync(path.join(root, d)), d);
});

test("the desktop app gets every file and folder the server sends from its own folder", () => {
  const root = path.join(__dirname, "..");
  const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
  // Folders the server makes at run time, or that are optional, aren't part of the app
  const runtime = new Set(["eval-results", "public", "data"]);
  const used = [...new Set([...server.matchAll(/path\.join\(__dirname, '([^'\/]+)'/g)].map(m => m[1]))].filter(f => !runtime.has(f));
  const copied = new Set([...Prepare.FILES, ...Prepare.DIRS]);
  assert.deepStrictEqual(used.filter(f => !copied.has(f)), []);
});

const Updates = require("../desktop/updates");

test("updates: release notes become plain text, trimmed when long", () => {
  assert.strictEqual(Updates.notesText({ releaseNotes: "<h2>New</h2><ul><li>Faster board</li><li>Fix &amp; tidy</li></ul>" }), "New\n• Faster board\n• Fix & tidy");
  assert.match(Updates.notesText({ releaseNotes: [{ version: "1.2.0", note: "<p>One</p>" }] }), /^1\.2\.0\nOne/);
  assert.match(Updates.notesText({}), /No release notes/);
  assert.match(Updates.notesText({ releaseNotes: "x".repeat(2000) }), /full notes on the release page/);
});

test("updates: offered unless turned off or skipped, and a manual check always shows it", () => {
  const info = { version: "1.3.0" };
  assert.strictEqual(Updates.shouldOffer(info, {}), true);
  assert.strictEqual(Updates.shouldOffer(info, { skipVersion: "1.3.0" }), false);
  assert.strictEqual(Updates.shouldOffer({ version: "1.4.0" }, { skipVersion: "1.3.0" }), true);
  assert.strictEqual(Updates.shouldOffer(info, { updates: "off" }), false);
  assert.strictEqual(Updates.shouldOffer(info, { updates: "off", skipVersion: "1.3.0" }, { manual: true }), true);
  assert.strictEqual(Updates.shouldOffer(null, {}), false);
});

test("updates: checked at most once a day on its own", () => {
  const now = 10 * 86400000;
  assert.strictEqual(Updates.dueForCheck({}, now), true);
  assert.strictEqual(Updates.dueForCheck({ lastUpdateCheck: now - 3600000 }, now), false);
  assert.strictEqual(Updates.dueForCheck({ lastUpdateCheck: now - 86400000 }, now), true);
  assert.strictEqual(Updates.dueForCheck({ updates: "off" }, now), false);
  const offer = Updates.offerMessage({ version: "1.3.0", releaseNotes: "Notes" }, "1.2.0");
  assert.match(offer.message, /1\.3\.0 is available\. You have 1\.2\.0/);
  assert.deepStrictEqual(offer.buttons, ["Download and install", "Later", "Skip this version"]);
});

test("desktop build publishes to GitHub Releases with the files auto-update needs", () => {
  const pkg = require("../desktop/package.json");
  assert.ok(pkg.dependencies["electron-updater"]);
  assert.ok(pkg.build.files.includes("updates.js"));
  assert.strictEqual(pkg.build.publish[0].provider, "github");
  assert.ok(pkg.build.mac.target.includes("zip"), "macOS auto-update needs the zip");
  assert.match(pkg.scripts.dist, /--publish never/);
});

test("pickAsset takes the newest release that has a build for the system, and says what it saw when none does", () => {
  const rel = (tag, names, extra = {}) => ({ tag_name: tag, assets: names.map(name => ({ name })), ...extra });
  const releases = [
    rel("v1.2.0", ["something-else.tar.gz"]),                                   // the newest has no build for us
    rel("b9001", ["llama-b9001-bin-ubuntu-x64.zip"], { draft: true }),          // a draft is skipped
    rel("b9000", ["llama-b9000-bin-ubuntu-x64.tar.gz", "llama-b9000-bin-win-cpu-x64.zip", "llama-b9000-bin-macos-arm64.zip"]),
    rel("b8999", ["llama-b8999-bin-ubuntu-x64.zip"])
  ];
  const linux = Runner.pickAsset(releases, "linux", "x64");
  assert.deepEqual([linux.release.tag_name, linux.asset.name], ["b9000", "llama-b9000-bin-ubuntu-x64.tar.gz"]);
  assert.equal(Runner.pickAsset(releases, "win32", "x64").asset.name, "llama-b9000-bin-win-cpu-x64.zip");
  assert.equal(Runner.pickAsset(releases, "darwin", "arm64").asset.name, "llama-b9000-bin-macos-arm64.zip");
  // One release (the old "latest" answer) still works
  assert.equal(Runner.pickAsset(releases[3], "linux", "x64").release.tag_name, "b8999");
  // None: the message names the newest release's files, so a renamed build shows in the log
  const none = Runner.pickAsset(releases, "linux", "arm64");
  assert.match(none.error, /No llama\.cpp build matching .*ubuntu-arm64.* in the last 3 releases\. v1\.2\.0 has: something-else\.tar\.gz/);
  assert.match(Runner.pickAsset([], "linux", "x64").error, /no releases/);
  assert.match(Runner.pickAsset({ message: "rate limited" }, "linux", "x64").error, /no releases/);
});

test("unpackCommands names Windows' own tar in full (Git bash's tar reads C: as a host), with PowerShell after it", () => {
  const win = Runner.unpackCommands("win32", "C:\\Temp\\llama.zip", "D:\\a\\runner", { SystemRoot: "C:\\Windows" });
  assert.deepStrictEqual(win[0], ["C:\\Windows\\System32\\tar.exe", ["-xf", "C:\\Temp\\llama.zip", "-C", "D:\\a\\runner"]]);
  assert.equal(win[1][0], "powershell.exe");
  assert.deepStrictEqual(win[1][1].slice(-2), ["C:\\Temp\\llama.zip", "D:\\a\\runner"]);
  assert.equal(Runner.unpackCommands("win32", "a.zip", "out", {})[0][0], "C:\\Windows\\System32\\tar.exe");
  assert.deepStrictEqual(Runner.unpackCommands("linux", "/tmp/a.tar.gz", "/out").map(c => c[0]), ["tar", "unzip"]);
  assert.deepStrictEqual(Runner.unpackCommands("darwin", "/tmp/a.zip", "/out")[1], ["unzip", ["-q", "-o", "/tmp/a.zip", "-d", "/out"]]);
});
