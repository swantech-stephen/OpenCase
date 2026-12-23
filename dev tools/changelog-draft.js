// A starting draft for the next changelog entry (#1358): the pull requests merged since the last release tag (or
// since the beginning when there is none), newest first. It is a list of titles, not the entry: rewrite it by what a
// user would notice before it goes in CHANGELOG.md.
// Run: npm run changelog   (or: node "dev tools/changelog-draft.js" [since-tag])
const { execFileSync } = require("child_process");
const path = require("path");

/** Merged pull requests from `git log --first-parent --merges --format=%s%x1f%b%x1e`: [{ number, title }] */
function parseMerges(log) {
  const out = [];
  for (const record of String(log || "").split("\x1e")) {
    const [subject = "", body = ""] = record.split("\x1f");
    const m = /^Merge pull request #(\d+) from /.exec(subject.trim());
    if (!m) continue;   // a branch merged by hand, not a pull request
    const title = body.split(/\r?\n/).map(line => line.trim()).find(Boolean) || "(no title)";
    out.push({ number: Number(m[1]), title });
  }
  return out;
}

/** The draft, as Markdown */
function draft(merges, { since = "" } = {}) {
  const head = since ? `Merged since ${since}: ${merges.length}` : `Merged so far: ${merges.length}`;
  return [head, "", ...merges.map(pr => `- ${pr.title} (#${pr.number})`)].join("\n");
}

if (require.main === module) {
  const git = args => execFileSync("git", args, { cwd: path.join(__dirname, ".."), encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  let since = process.argv[2] || "";
  if (!since) { try { since = git(["describe", "--tags", "--abbrev=0", "--match", "v*"]).trim(); } catch { since = ""; } }
  const range = since ? [`${since}..HEAD`] : [];
  console.log(draft(parseMerges(git(["log", ...range, "--first-parent", "--merges", "--format=%s%x1f%b%x1e"])), { since }));
}

module.exports = { parseMerges, draft };
