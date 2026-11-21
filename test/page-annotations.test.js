// Run with: npm test
// Exhibit page annotations: normalized geometry, serialization, hit testing, undo history and SVG markup.
const test = require("node:test");
const assert = require("node:assert/strict");
const PA = require("../modules/page-annotations");
const M = require("../modules/page-viewer-math");

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("screen and page coordinates round-trip at any zoom, pan and rotation", () => {
  for (const rotation of [0, 90, 180, 270, 450, -90, 37]) {
    for (const scale of [0.4, 1, 3.5]) {
      const g = { imgW: 800, imgH: 1100, rotation, scale };
      const pan = { x: 42, y: -17 };
      const p = M.pageToPoint(0.3, 0.8, pan, g);
      const back = M.pointToPage(p.x, p.y, pan, g);
      close(back.x, 0.3, 1e-6);
      close(back.y, 0.8, 1e-6);
    }
  }
});

test("the page centre is at the pan offset and a quarter turn moves the top edge to the right", () => {
  const g = { imgW: 100, imgH: 200, rotation: 0, scale: 1 };
  const c = M.pageToPoint(0.5, 0.5, { x: 10, y: 20 }, g);
  assert.deepEqual([c.x, c.y], [10, 20]);
  const top = M.pageToPoint(0.5, 0, { x: 0, y: 0 }, { ...g, rotation: 90 });
  close(top.x, 100);
  close(top.y, 0);
});

test("an annotation keeps the same page coordinates when the view zooms", () => {
  const g1 = { imgW: 1000, imgH: 1000, rotation: 0, scale: 0.5 };
  const g2 = { ...g1, scale: 2 };
  const screen = M.pageToPoint(0.25, 0.75, { x: 0, y: 0 }, g1);
  const page = M.pointToPage(screen.x, screen.y, { x: 0, y: 0 }, g1);
  const screen2 = M.pageToPoint(page.x, page.y, { x: 0, y: 0 }, g2);
  assert.equal(screen2.x, screen.x * 4);
  assert.equal(screen2.y, screen.y * 4);
});

test("rectFromPoints orders and clamps corners", () => {
  const r = PA.rectFromPoints({ x: 0.9, y: 0.8 }, { x: -0.2, y: 0.1 });
  assert.deepEqual(r, { x: 0, y: 0.1, w: 0.9, h: 0.7000000000000001 });
});

test("normalize accepts good shapes and rejects broken ones", () => {
  const box = PA.normalize({ type: "box", color: "red", x: 0.1, y: 0.1, w: 0.2, h: 0.3 });
  assert.equal(box.type, "box");
  assert.equal(box.color, "red");
  assert.ok(box.id);
  assert.equal(PA.normalize({ type: "highlight", x: 0.5, y: 0.5, w: 0.0001, h: 0.2 }), null, "a stray click is not a highlight");
  assert.equal(PA.normalize({ type: "pen", points: [[0.1, 0.1]] }), null);
  assert.equal(PA.normalize({ type: "nope" }), null);
  assert.equal(PA.normalize(null), null);
  assert.equal(PA.normalize({ type: "highlight", color: "plaid", x: 0, y: 0, w: 0.5, h: 0.5 }).color, "yellow");
});

test("normalize clamps coordinates to the page and caps note text", () => {
  const note = PA.normalize({ type: "note", x: 3, y: -1, text: "x".repeat(5000) });
  assert.equal(note.x, 1);
  assert.equal(note.y, 0);
  assert.equal(note.text.length, PA.MAX_NOTE_LENGTH);
  const pen = PA.normalize({ type: "pen", points: [[-1, 0.5], [2, 0.5], ["a", "b"]] });
  assert.deepEqual(pen.points, [[0, 0.5], [1, 0.5]]);
});

test("annotations survive a JSON save and load unchanged", () => {
  const page = { annotations: [
    PA.normalize({ type: "highlight", color: "green", x: 0.1, y: 0.2, w: 0.3, h: 0.05 }),
    PA.normalize({ type: "pen", color: "blue", points: [[0.1, 0.1], [0.2, 0.15], [0.3, 0.1]] }),
    PA.normalize({ type: "note", x: 0.5, y: 0.5, text: "See paragraph 4" })
  ] };
  const reloaded = JSON.parse(JSON.stringify({ pages: [page] }));
  PA.normalizePages(reloaded.pages);
  assert.deepEqual(reloaded.pages[0].annotations, page.annotations);
});

test("old pages without annotations stay without the key; bad entries are dropped", () => {
  const pages = [{ imageBase64: "x" }, { annotations: "junk" }, { annotations: [{ type: "box", x: 0, y: 0, w: 0.5, h: 0.5 }, { type: "?" }] }, null];
  PA.normalizePages(pages);
  assert.equal("annotations" in pages[0], false);
  assert.equal("annotations" in pages[1], false);
  assert.equal(pages[2].annotations.length, 1);
  PA.normalizePages(undefined);
});

test("simplifyStroke drops near-duplicates, keeps the end, and caps the count", () => {
  const dense = Array.from({ length: 2000 }, (_, i) => [i / 10000, 0.5]);
  const out = PA.simplifyStroke(dense, 0, 600);
  assert.ok(out.length <= 600);
  assert.deepEqual(out[out.length - 1], dense[dense.length - 1]);
  assert.equal(PA.simplifyStroke([[0, 0], [0.0001, 0], [0.5, 0]]).length, 2);
});

test("hit testing: highlights inside, boxes and pens on their lines, notes near the pin", () => {
  const hl = PA.normalize({ type: "highlight", x: 0.2, y: 0.2, w: 0.4, h: 0.1 });
  const box = PA.normalize({ type: "box", x: 0.1, y: 0.5, w: 0.5, h: 0.4 });
  const pen = PA.normalize({ type: "pen", points: [[0.1, 0.1], [0.9, 0.1]] });
  const note = PA.normalize({ type: "note", x: 0.7, y: 0.7, text: "n" });
  assert.ok(PA.hitTest(hl, 0.4, 0.25));
  assert.ok(!PA.hitTest(hl, 0.8, 0.25));
  assert.ok(PA.hitTest(box, 0.1, 0.7), "box edge");
  assert.ok(!PA.hitTest(box, 0.35, 0.7), "box middle is not hit");
  assert.ok(PA.hitTest(pen, 0.5, 0.105));
  assert.ok(!PA.hitTest(pen, 0.5, 0.2));
  assert.ok(PA.hitTest(note, 0.705, 0.705));
  assert.equal(PA.hitFind([hl, pen], 0.4, 0.25, 0.01).id, hl.id);
  assert.equal(PA.hitFind([hl], 0.9, 0.9, 0.01), null);
});

test("undo reverses the last add, delete and edit in order", () => {
  const h = PA.createHistory();
  const list = [];
  const a = PA.normalize({ type: "highlight", x: 0.1, y: 0.1, w: 0.2, h: 0.2 });
  const b = PA.normalize({ type: "note", x: 0.5, y: 0.5, text: "first" });
  list.push(a); h.added(a);
  list.push(b); h.added(b);
  h.updated(b); b.text = "second";
  const removedAt = list.indexOf(a);
  h.removed(a, removedAt); list.splice(removedAt, 1);
  assert.equal(list.length, 1);

  h.undo(list);
  assert.deepEqual(list.map(x => x.id), [a.id, b.id], "deleted mark is back in its place");
  h.undo(list);
  assert.equal(list[1].text, "first", "edit undone");
  h.undo(list);
  assert.deepEqual(list.map(x => x.id), [a.id]);
  h.undo(list);
  assert.equal(list.length, 0);
  assert.equal(h.undo(list), null);
  assert.equal(h.size, 0);
});

test("svgMarkup scales normalized shapes to the image box and escapes ids", () => {
  const list = [
    { id: 'a"b', type: "highlight", color: "yellow", x: 0.1, y: 0.2, w: 0.5, h: 0.1 },
    { id: "p", type: "pen", color: "red", points: [[0, 0], [1, 1]] },
    { id: "n", type: "note", color: "blue", x: 0.5, y: 0.5, text: "hi" }
  ];
  const svg = PA.svgMarkup(list, 1000, 2000);
  assert.match(svg, /x="100" y="400" width="500" height="200"/);
  assert.match(svg, /d="M0 0 L1000 2000"/);
  assert.ok(svg.includes('data-ann="a&quot;b"'));
  assert.ok(!svg.includes("note"), "notes are pins, not svg");
  assert.ok(PA.svgMarkup(list, 100, 100, { kinds: ["note"] }) === "");
});

test("notes are listed per exhibit with page and number", () => {
  const ex = { pages: [
    { annotations: [PA.normalize({ type: "note", x: 0.1, y: 0.1, text: "a" }), PA.normalize({ type: "box", x: 0, y: 0, w: 0.5, h: 0.5 })] },
    {},
    { annotations: [PA.normalize({ type: "note", x: 0.2, y: 0.2, text: "b" }), PA.normalize({ type: "note", x: 0.3, y: 0.3, text: "c" })] }
  ] };
  assert.deepEqual(PA.exhibitNotes(ex).map(n => [n.pageIndex, n.number, n.text]), [[0, 1, "a"], [2, 1, "b"], [2, 2, "c"]]);
  assert.deepEqual(PA.summary(ex.pages[0]), { total: 2, notes: 1 });
  assert.deepEqual(PA.summary({}), { total: 0, notes: 0 });
});
