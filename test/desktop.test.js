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
