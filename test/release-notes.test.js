// Release notes come from the changelog (#1358), and the changelog's draft from what was merged.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { entryFor, notes } = require("../dev tools/release-notes");
const { parseMerges, draft } = require("../dev tools/changelog-draft");

const SAMPLE = `# Changelog

Intro.

## 1.2.0 (2027-03-01)

### New

- A thing.

## v1.1.0

- An older thing.

## 1.0.0

First.
`;

test("the entry for a version is its section, without the heading", () => {
  assert.equal(entryFor(SAMPLE, "1.2.0"), "### New\n\n- A thing.");
  assert.equal(entryFor(SAMPLE, "v1.2.0"), "### New\n\n- A thing.", "a tag name works");
  assert.equal(entryFor(SAMPLE, "1.1.0"), "- An older thing.", "a heading written with a v");
  assert.equal(entryFor(SAMPLE, "1.0.0"), "First.", "the last section runs to the end");
  assert.equal(entryFor(SAMPLE, "1.2"), "", "not a prefix match");
  assert.equal(entryFor(SAMPLE, "2.0.0"), "");
  assert.equal(entryFor(SAMPLE, ""), "");
});

test("unsigned builds add how to open the installer; a missing entry gives nothing", () => {
  assert.equal(notes(SAMPLE, "1.0.0"), "First.");
  const unsigned = notes(SAMPLE, "1.0.0", { unsigned: true });
  assert.match(unsigned, /^First\.\n\n\*\*Opening the installer\.\*\*/);
  assert.match(unsigned, /Run anyway/);
  assert.match(unsigned, /right-click/);
  assert.equal(notes(SAMPLE, "9.9.9", { unsigned: true }), "");
});

test("the changelog has an entry for the version in package.json, so a tag of it has notes", () => {
  const changelog = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
  const { version } = require("../package.json");
  const entry = entryFor(changelog, version);
  assert.ok(entry.length > 200, `CHANGELOG.md needs a "## ${version}" entry`);
  assert.doesNotMatch(entry, /\(#\d+\)/, "the entry is written for users, not a list of pull requests");
  assert.equal(require("../desktop/package.json").version, version, "the desktop app's version matches");
});

test("merged pull requests are read from the log, newest first, and hand merges are left out", () => {
  const log = [
    "Merge pull request #12 from someone/fix-thing\x1fFix the thing\n\nMore words.\n",
    "Merge branch 'main' into feature\x1f\n",
    "Merge pull request #9 from someone/add-thing\x1f\n  Add a thing  \n",
    "Merge pull request #7 from someone/empty\x1f\n"
  ].join("\x1e") + "\x1e";
  const merges = parseMerges(log);
  assert.deepEqual(merges, [{ number: 12, title: "Fix the thing" }, { number: 9, title: "Add a thing" }, { number: 7, title: "(no title)" }]);
  assert.equal(draft(merges, { since: "v1.0.0" }), "Merged since v1.0.0: 3\n\n- Fix the thing (#12)\n- Add a thing (#9)\n- (no title) (#7)");
  assert.match(draft([], {}), /^Merged so far: 0/);
  assert.deepEqual(parseMerges(""), []);
});

test("the desktop workflow writes the notes before it builds a tag, and puts them in the draft release", () => {
  const yml = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "desktop.yml"), "utf8");
  const write = yml.indexOf("release-notes.js");
  const build = yml.indexOf("npm run release");
  assert.ok(write > 0 && write < build, "the notes are written before the build that publishes");
  assert.match(yml, /gh release edit/);
  assert.equal(require("../desktop/package.json").build.releaseInfo.releaseNotesFile, "release-notes.md");
});
