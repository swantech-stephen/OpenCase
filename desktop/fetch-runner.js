// Build step (issue #284): downloads llama.cpp's llama-server for the platform being packaged into desktop/runner/,
// which electron-builder ships as an extra resource. node fetch-runner.js [platform] [arch]
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const { assetPattern, findServer } = require("./runner");

async function main() {
  const platform = process.argv[2] || process.platform;
  const arch = process.argv[3] || process.arch;
  const out = path.join(__dirname, "runner");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const headers = { "User-Agent": "opencase-desktop-build", Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const rel = await (await fetch("https://api.github.com/repos/ggml-org/llama.cpp/releases/latest", { headers })).json();
  const pattern = assetPattern(platform, arch);
  const asset = (rel.assets || []).find(a => pattern.test(a.name));
  if (!asset) throw new Error(`No llama.cpp asset matching ${pattern} in ${rel.tag_name}`);
  console.log(`llama.cpp ${rel.tag_name}: ${asset.name}`);
  const file = path.join(os.tmpdir(), asset.name);
  const res = await fetch(asset.browser_download_url, { headers: { "User-Agent": headers["User-Agent"] } });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  try { execFileSync("tar", ["-xf", file, "-C", out]); }
  catch { execFileSync("unzip", ["-q", "-o", file, "-d", out]); }
  fs.rmSync(file, { force: true });
  const server = findServer(out, platform);
  if (!server) throw new Error("llama-server isn't in the release archive.");
  if (platform !== "win32") fs.chmodSync(server, 0o755);
  fs.writeFileSync(path.join(out, "VERSION.txt"), `llama.cpp ${rel.tag_name} (${asset.name}), MIT licence: https://github.com/ggml-org/llama.cpp\n`);
  console.log(`Runner ready: ${path.relative(__dirname, server)}`);
}

main().catch(err => { console.error(err.message); process.exit(1); });
