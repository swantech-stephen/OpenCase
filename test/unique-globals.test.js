// Every browser module shares one window, so two files that define the same global name silently override each
// other: whichever loads last wins (sdOpts in the summary-judgment and supplement drafts, readTheAnswer). This
// fails when a top-level window.<name> or a shared module's namespace is defined twice, and when a module adds its
// own copy of the HTML escape helper instead of using esc() from esc.js.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "modules");
const files = fs.readdirSync(dir).filter(f => f.endsWith(".js"));
const read = f => fs.readFileSync(path.join(dir, f), "utf8");

test("no two modules define the same global", () => {
  const seen = new Map(), dupes = [];
  for (const f of files) {
    const src = read(f);
    const names = new Set([
      ...[...src.matchAll(/^window\.([A-Za-z0-9_$]+)\s*=(?!=)/gm)].map(m => m[1]),
      ...[...src.matchAll(/\broot\.([A-Za-z0-9_$]+)\s*=\s*factory\(/g)].map(m => m[1]),
    ]);
    for (const n of names) {
      if (seen.has(n)) dupes.push(`${n}: ${seen.get(n)} and ${f}`);
      else seen.set(n, f);
    }
  }
  assert.deepStrictEqual(dupes, [], "rename one of each pair, or call the other module's function");
});

test("modules use esc() instead of their own escape helper", () => {
  const copies = files.filter(f => /^window\.[A-Za-z0-9_]*Esc\s*=/m.test(read(f)));
  assert.deepStrictEqual(copies, [], "use esc() from esc.js");
});
