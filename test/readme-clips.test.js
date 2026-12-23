// The README's animated clips (dev tools/readme-clips.js): each one the tool can record is shown in the README or the tour with
// its description, opens a sample matter that exists, and has steps with captions short enough to read
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { CLIPS } = require("../dev tools/readme-clips.js");
const DemoCases = require("../modules/demo-cases");

// the README is the short version; the tour (docs/TOUR.md) shows the rest
const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "docs", "TOUR.md"), "utf8").replace(/\(screenshots\//g, "(docs/screenshots/");

test("every clip is recorded, shown in the README and opens a real sample matter", () => {
  const names = Object.keys(CLIPS);
  assert.ok(names.length >= 3);
  for (const name of names) {
    const clip = CLIPS[name];
    assert.ok(fs.existsSync(path.join(__dirname, "..", "docs", "screenshots", `clip-${name}.gif`)), `clip-${name}.gif is missing: npm run clips -- ${name}`);
    assert.ok(readme.includes(`(docs/screenshots/clip-${name}.gif)`), `neither the README nor the tour shows clip-${name}.gif`);
    assert.ok(DemoCases.DEMO_CASES[clip.matter], `${name} opens "${clip.matter}", which isn't a sample matter`);
    assert.ok(clip.alt && clip.alt.length > 30, `${name} needs a description for people who can't see it`);
    assert.ok(clip.steps.length >= 3);
    for (const step of clip.steps) {
      assert.ok(step.say && step.say.length <= 70, `${name}: a caption has to fit on one line: "${step.say}"`);
      assert.ok(!step.do || typeof step.do === "function");
    }
  }
});

test("a clip file in the folder is one the tool can record again", () => {
  const files = fs.readdirSync(path.join(__dirname, "..", "docs", "screenshots")).filter(f => /^clip-.*\.gif$/.test(f));
  assert.deepStrictEqual(files.map(f => f.slice(5, -4)).sort(), Object.keys(CLIPS).sort());
});
