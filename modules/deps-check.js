// Server-only: the first thing server.js runs. After an update that added a package, `npm run start` used to stop
// on a stack trace ("Cannot find module 'node-forge'"). This finds the packages package.json lists that aren't
// installed and installs them (npm install), saying so in plain words; if that can't be done it says what to type.
// Only Node's own modules are used, since anything else might be the thing that is missing.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

/** The dependencies in package.json that aren't installed under `root` */
function missing(root, { exists = fs.existsSync, read = fs.readFileSync } = {}) {
  let pkg;
  try { pkg = JSON.parse(read(path.join(root, "package.json"), "utf8")); } catch { return []; }
  return Object.keys(pkg.dependencies || {}).filter(name => !exists(path.join(root, "node_modules", ...name.split("/"), "package.json")));
}

/** What to tell the person: before installing, after it worked, and when it didn't */
function messages(names) {
  const list = names.join(", ");
  const s = names.length === 1 ? "" : "s";
  return {
    start: `SuperSuit needs ${names.length} package${s} that ${names.length === 1 ? "isn't" : "aren't"} installed yet (${list}). Installing now; this happens once after an update.`,
    done: "Installed. Starting SuperSuit.",
    failed: `Couldn't install the package${s} SuperSuit needs (${list}). In this folder, run:  npm install  and then start SuperSuit again.`
  };
}

/**
 * Installs what is missing. Returns { ok, installed } and never throws; OPENCASE_NO_AUTO_INSTALL=1 only reports.
 * `run` and `log` are passed in by the tests.
 */
function ensure(root, { env = process.env, log = console.log, run = defaultRun, find = missing } = {}) {
  const names = find(root);
  if (!names.length) return { ok: true, installed: [] };
  const say = messages(names);
  if (env.OPENCASE_NO_AUTO_INSTALL === "1") { log(say.failed); return { ok: false, installed: [] }; }
  log(say.start);
  const worked = run(root) && !find(root).length;
  log(worked ? say.done : say.failed);
  return { ok: worked, installed: worked ? names : [] };
}

function defaultRun(root) {
  // npm is npm.cmd on Windows, which needs a shell to run
  const result = spawnSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  return result.status === 0;
}

module.exports = { missing, messages, ensure };
