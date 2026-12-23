const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Deps = require("../modules/deps-check");

const folder = deps => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deps-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ dependencies: deps, devDependencies: { "only-for-tests": "1" } }));
  return dir;
};
const install = (dir, name) => {
  const at = path.join(dir, "node_modules", ...name.split("/"));
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "package.json"), "{}");
};

test("missing lists the dependencies that aren't installed, scoped names included, and never the dev ones", () => {
  const dir = folder({ express: "^4", "node-forge": "^1", "@scope/pkg": "^1" });
  assert.deepEqual(Deps.missing(dir), ["express", "node-forge", "@scope/pkg"]);
  install(dir, "express");
  install(dir, "@scope/pkg");
  assert.deepEqual(Deps.missing(dir), ["node-forge"]);
  install(dir, "node-forge");
  assert.deepEqual(Deps.missing(dir), []);
  assert.deepEqual(Deps.missing(path.join(dir, "nowhere")), []);   // no package.json: nothing to say
});

test("this checkout has everything server.js needs", () => {
  assert.deepEqual(Deps.missing(path.join(__dirname, "..")), []);
});

test("ensure installs what is missing, says so in plain words, and reports when it can't", () => {
  const dir = folder({ "node-forge": "^1" });
  const said = [];
  const worked = Deps.ensure(dir, { env: {}, log: m => said.push(m), run: root => { install(root, "node-forge"); return true; } });
  assert.deepEqual(worked, { ok: true, installed: ["node-forge"] });
  assert.match(said[0], /needs 1 package that isn't installed yet \(node-forge\)\. Installing now/);
  assert.equal(said[1], "Installed. Starting SuperSuit.");
  // Nothing missing: silent
  const quiet = [];
  assert.deepEqual(Deps.ensure(dir, { env: {}, log: m => quiet.push(m), run: () => { throw new Error("not run"); } }), { ok: true, installed: [] });
  assert.deepEqual(quiet, []);
  // npm failed, or ran and the package still isn't there
  for (const run of [() => false, () => true]) {
    const bad = folder({ a: "1", b: "1" });
    const out = [];
    assert.deepEqual(Deps.ensure(bad, { env: {}, log: m => out.push(m), run }), { ok: false, installed: [] });
    assert.match(out[1], /Couldn't install the packages SuperSuit needs \(a, b\)\. In this folder, run: {2}npm install/);
  }
  // Told not to install: says what to type and runs nothing
  const off = [];
  assert.equal(Deps.ensure(folder({ a: "1" }), { env: { OPENCASE_NO_AUTO_INSTALL: "1" }, log: m => off.push(m), run: () => { throw new Error("not run"); } }).ok, false);
  assert.match(off[0], /npm install/);
  assert.equal(off.length, 1);
});
