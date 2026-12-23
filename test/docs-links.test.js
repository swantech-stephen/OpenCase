// The front door stays in order: every file a document links to is in the repository, every heading it jumps to
// exists, and no document sends people to a download that isn't there.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const docs = ["README.md", "CONTRIBUTING.md", "SECURITY.md", "AGENTS.md", "CHANGELOG.md", ...fs.readdirSync(path.join(root, "docs")).filter(f => f.endsWith(".md")).map(f => `docs/${f}`),
  "dev tools/README.md", "bench/README.md"].filter(f => fs.existsSync(path.join(root, f)));

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces to hyphens */
const anchor = heading => heading.trim().toLowerCase().replace(/[`*_]/g, "").replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
const anchorsOf = text => new Set([...text.replace(/```[\s\S]*?```/g, "").matchAll(/^#{1,6} +(.+)$/gm)].map(m => anchor(m[1])));
/** [text](target) and ![alt](target), outside code */
const linksOf = text => {
  const plain = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return [...plain.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?: "[^"]*")?\)/g), ...plain.matchAll(/<(?:img|a)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]);
};

test("every relative link and picture in the documents points at a file that exists", () => {
  const broken = [];
  for (const doc of docs) {
    const text = fs.readFileSync(path.join(root, doc), "utf8");
    for (const target of linksOf(text)) {
      if (/^(https?:|mailto:)/.test(target)) continue;
      const [file, hash] = target.split("#");
      const at = file ? path.join(root, path.dirname(doc), decodeURIComponent(file)) : path.join(root, doc);
      if (!fs.existsSync(at)) { broken.push(`${doc}: ${target}`); continue; }
      if (hash && at.endsWith(".md") && !anchorsOf(fs.readFileSync(at, "utf8")).has(hash.toLowerCase())) broken.push(`${doc}: no heading for ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test("links to this project use its name, and none promise a release download that may not exist", () => {
  const wrong = [];
  for (const doc of [...docs, "index.html"]) {
    const text = fs.readFileSync(path.join(root, doc), "utf8");
    for (const [url] of text.matchAll(/https:\/\/github\.com\/swantech-stephen\/[\w.-]+[^\s)"'<]*/g)) {
      if (!url.startsWith("https://github.com/swantech-stephen/SuperSuit")) wrong.push(`${doc}: ${url}`);
      // "releases/latest" is a 404 until a release is published; the releases page always answers
      if (/\/releases\/latest/.test(url)) wrong.push(`${doc}: ${url}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("every screenshot the README and the landing page show is in docs/screenshots, and none there is unused", () => {
  const shown = new Set();
  for (const doc of [...docs, "index.html"]) {
    for (const [, name] of fs.readFileSync(path.join(root, doc), "utf8").matchAll(/docs\/screenshots\/([\w.-]+\.(?:png|gif))/g)) shown.add(name);
    for (const [, name] of fs.readFileSync(path.join(root, doc), "utf8").matchAll(/["(]screenshots\/([\w.-]+\.(?:png|gif))/g)) shown.add(name);
  }
  const have = new Set(fs.readdirSync(path.join(root, "docs", "screenshots")).filter(f => /\.(png|gif)$/.test(f)));
  assert.deepEqual([...shown].filter(n => !have.has(n)), [], "shown but missing");
  assert.deepEqual([...have].filter(n => !shown.has(n)).sort(), [], "in the folder but shown nowhere");
});
