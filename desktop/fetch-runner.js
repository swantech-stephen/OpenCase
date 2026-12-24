// Build step (issue #284): downloads llama.cpp's llama-server for the platform being packaged into desktop/runner/,
// which electron-builder ships as an extra resource. node fetch-runner.js [platform] [arch]
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const { pickAsset, unpackCommands, findServer } = require("./runner");

async function main() {
  const platform = process.argv[2] || process.platform;
  const arch = process.argv[3] || process.arch;
  const out = path.join(__dirname, "runner");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const headers = { "User-Agent": "supersuit-desktop-build", Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  // The newest release that has a build for this system: the very latest one doesn't always
  const res0 = await fetch("https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=30", { headers });
  if (!res0.ok) throw new Error(`Couldn't list llama.cpp's releases: ${res0.status}`);
  const picked = pickAsset(await res0.json(), platform, arch);
  if (picked.error) throw new Error(picked.error);
  const { release: rel, asset } = picked;
  console.log(`llama.cpp ${rel.tag_name}: ${asset.name}`);
  const file = path.join(os.tmpdir(), asset.name);
  const res = await fetch(asset.browser_download_url, { headers: { "User-Agent": headers["User-Agent"] } });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  // The archive is unpacked on the machine doing the build, so by that machine's tools, whatever is being packaged
  const tried = [];
  for (const [program, args] of unpackCommands(process.platform, file, out)) {
    try { execFileSync(program, args, { stdio: ["ignore", "ignore", "pipe"] }); tried.length = 0; break; }
    catch (err) { tried.push(`${program}: ${String(err.stderr || err.message).trim().split("\n")[0]}`); }
  }
  if (tried.length) throw new Error(`Couldn't unpack ${asset.name}. ${tried.join("; ")}`);
  fs.rmSync(file, { force: true });
  const server = findServer(out, platform);
  if (!server) throw new Error("llama-server isn't in the release archive.");
  if (platform !== "win32") fs.chmodSync(server, 0o755);
  fs.writeFileSync(path.join(out, "VERSION.txt"), `llama.cpp ${rel.tag_name} (${asset.name}), MIT licence: https://github.com/ggml-org/llama.cpp\n`);
  console.log(`Runner ready: ${path.relative(__dirname, server)}`);
}

main().catch(err => { console.error(err.message); process.exit(1); });
