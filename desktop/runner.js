// The desktop app's local model runner (issue #284): llama.cpp's llama-server, which answers the same
// OpenAI-style API LM Studio does, on the port SuperSuit already uses for LM Studio (1234). Pure helpers, so
// fetch-runner.js (build time), main.js (the app) and the tests share them.
const fs = require("fs");
const path = require("path");

const RUNNER_PORT = 1234;

/** The llama.cpp release asset for a platform: the CPU build, which runs anywhere (Metal is built in on macOS). */
function assetPattern(platform, arch) {
  if (platform === "win32") return arch === "arm64" ? /-bin-win-cpu-arm64\.zip$/ : /-bin-win-cpu-x64\.zip$/;
  if (platform === "darwin") return arch === "x64" ? /-bin-macos-x64\.(zip|tar\.gz)$/ : /-bin-macos-arm64\.(zip|tar\.gz)$/;
  return arch === "arm64" ? /-bin-ubuntu-arm64\.(zip|tar\.gz)$/ : /-bin-ubuntu-x64\.(zip|tar\.gz)$/;
}

/**
 * The release to build from, out of llama.cpp's recent releases (newest first): the newest one that has a build for
 * this system. The newest release doesn't always carry every build (one published mid-upload, or a release of
 * something else in the same repository), so the ones before it are tried too. Returns { release, asset }, or
 * { error } naming what the newest release does hold, so a changed file name shows in the build log.
 */
function pickAsset(releases, platform, arch) {
  const pattern = assetPattern(platform, arch);
  const list = (Array.isArray(releases) ? releases : [releases]).filter(r => r && Array.isArray(r.assets) && !r.draft);
  for (const release of list) {
    const asset = release.assets.find(a => pattern.test(a.name));
    if (asset) return { release, asset };
  }
  const newest = list[0];
  const seen = newest ? newest.assets.map(a => a.name).slice(0, 40).join(", ") || "no files" : "no releases";
  return { error: `No llama.cpp build matching ${pattern} in the last ${list.length} release${list.length === 1 ? "" : "s"}. ${newest ? `${newest.tag_name} has: ${seen}` : seen}` };
}

/**
 * The commands to try, in order, to unpack a release archive: [program, args] pairs. On Windows the build runs under
 * Git's bash, whose own tar reads "C:\\path" as a remote host, so Windows' tar (which also reads .zip) is named in
 * full, with PowerShell after it.
 */
function unpackCommands(platform, file, out, env = process.env) {
  if (platform === "win32") {
    const system = path.win32.join(env.SystemRoot || env.windir || "C:\\Windows", "System32");
    return [
      [path.win32.join(system, "tar.exe"), ["-xf", file, "-C", out]],
      ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Expand-Archive -LiteralPath $args[0] -DestinationPath $args[1] -Force", file, out]]
    ];
  }
  return [["tar", ["-xf", file, "-C", out]], ["unzip", ["-q", "-o", file, "-d", out]]];
}

/** The llama-server program inside an unpacked release, wherever the archive put it; null if it isn't there. */
function findServer(dir, platform = process.platform) {
  const want = platform === "win32" ? "llama-server.exe" : "llama-server";
  if (!fs.existsSync(dir)) return null;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name === want) return p;
    }
  }
  return null;
}

/** Arguments for llama-server: the model, loopback only, the LM Studio port, chat templates on. */
function serverArgs({ model, port = RUNNER_PORT, context = 8192 }) {
  return ["-m", model, "--host", "127.0.0.1", "--port", String(port), "-c", String(context), "--jinja"];
}

function loadModels(dir = __dirname) {
  return JSON.parse(fs.readFileSync(path.join(dir, "models.json"), "utf8")).models;
}

/** The desktop settings file: { model: path to a .gguf, mode: "bundled" | "external" }. */
function readSettings(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { return {}; }
}
function writeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
}

/** What to do at start: use a runner already answering on the port, start the bundled one, or ask (setup). */
function plan({ externalUp, settings, serverPath }) {
  if (externalUp) return "external";
  if (settings.mode === "external") return "external";
  if (settings.model && fs.existsSync(settings.model) && serverPath) return "bundled";
  return "setup";
}

module.exports = { RUNNER_PORT, assetPattern, pickAsset, unpackCommands, findServer, serverArgs, loadModels, readSettings, writeSettings, plan };
