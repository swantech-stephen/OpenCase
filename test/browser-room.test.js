// Browser room (#1342): what the workspace says about this browser's storage and about a save that failed
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/browser-room");
const MB = B.MB;

test("sizes read the way a person says them", () => {
  assert.equal(B.size(0), "0 MB");
  assert.equal(B.size(300), "under 1 MB");
  assert.equal(B.size(310 * MB), "310 MB");
  assert.equal(B.size(1024 * MB), "1 GB");
  assert.equal(B.size(2.44 * 1024 * MB), "2.4 GB");
  assert.equal(B.size("x"), "0 MB");
});

test("out of room is told apart from other failures", () => {
  assert.equal(B.isFull({ name: "QuotaExceededError", message: "" }), true);
  assert.equal(B.isFull(new Error("The quota has been exceeded.")), true);
  assert.equal(B.isFull({ name: "UnknownError", message: "Internal error: no space left on device" }), true);
  assert.equal(B.isFull({ name: "DataCloneError", message: "could not be cloned" }), false);
  assert.equal(B.isFull(null), false);
  assert.equal(B.isFull("storage is full"), true);
});

test("the browser's answer is made safe: unknown, roomy, nearly full, kept or not", () => {
  assert.deepEqual(B.state(null, undefined), { known: false, used: 0, room: 0, left: 0, share: 0, low: false, kept: false, keptKnown: false });
  const roomy = B.state({ usage: 300 * MB, quota: 2000 * MB }, true);
  assert.deepEqual([roomy.known, roomy.left, roomy.low, roomy.kept, roomy.keptKnown], [true, 1700 * MB, false, true, true]);
  assert.equal(B.state({ usage: 1900 * MB, quota: 2000 * MB }, false).low, true);    // 95% used
  assert.equal(B.state({ usage: 60 * MB, quota: 100 * MB }, false).low, true);       // under 50 MB left
  assert.equal(B.state({ usage: 500 * MB, quota: 1000 * MB }, false).low, false);
  // More used than allowed, or nonsense, doesn't go negative
  const over = B.state({ usage: 120 * MB, quota: 100 * MB }, false);
  assert.deepEqual([over.left, over.share, over.low], [0, 1, true]);
  assert.equal(B.state({ usage: -5, quota: "lots" }, "yes").known, false);
});

test("the room and whether it is kept are said in plain sentences", () => {
  const s = B.state({ usage: 310 * MB, quota: 2048 * MB }, false);
  assert.equal(B.roomLine(s), "This browser is holding 310 MB for SuperSuit and allows about 2 GB, so about 1.7 GB is left.");
  assert.equal(B.roomLine(B.state(null)), "This browser didn't say how much room it has.");
  assert.match(B.keptLine(s), /hasn't agreed to keep this: if the computer runs low on disk space it may clear it/);
  assert.equal(B.keptLine(B.state({ usage: 1, quota: 2 }, true)), "The browser has agreed not to clear this on its own.");
  assert.equal(B.keptLine(B.state({ usage: 1, quota: 2 }, undefined)), "");
  assert.match(B.chipTitle(s), /^Where this case is saved\. Press for details\. This browser is holding 310 MB/);
  assert.equal(B.chipTitle(B.state(null)), "Where this case is saved. Press for details.");
});

test("a save that failed for lack of room: why, what is safe, what is at risk, what to do", () => {
  const s = B.state({ usage: 1999.6 * MB, quota: 2000 * MB }, false);
  const f = B.failure({ name: "QuotaExceededError", message: "" }, s, { lastSaved: "3:10 PM" });
  assert.equal(f.full, true);
  assert.equal(f.title, "This browser is out of room for the case");
  assert.match(f.lines[0], /run out of the room it allows SuperSuit, so the latest changes to this case are not saved/);
  assert.match(f.lines[1], /^Your work is still here in this tab\. The copy in this browser is from 3:10 PM; changes since the last save would be lost if this tab closes or reloads\.$/);
  assert.match(f.lines[2], /holding 2 GB for SuperSuit and allows about 2 GB, so almost none is left\./);
  assert.match(f.lines[3], /Keep a copy now, then free up room: clear the earlier versions kept for Undo/);
  assert.match(f.toast, /^Not saved: this browser is out of room for the case\. Press "Not saved in this browser" at the top/);
  // The browser gave another reason but reports no room left: still out of room
  assert.equal(B.failure({ name: "AbortError", message: "aborted" }, B.state({ usage: 100 * MB, quota: 100 * MB })).full, true);
});

test("a save that failed for another reason says the reason and doesn't blame room", () => {
  const f = B.failure(new Error("The database connection is closing."), B.state({ usage: 10 * MB, quota: 2000 * MB }, true));
  assert.equal(f.full, false);
  assert.equal(f.title, "The case isn't being saved in this browser");
  assert.equal(f.lines[0], "This browser couldn't save the latest changes to this case (The database connection is closing.).");
  assert.match(f.lines[1], /^Your work is still here in this tab\. Changes since the last save would be lost/);
  assert.equal(f.lines[f.lines.length - 1], "Keep a copy now, then try saving again.");
  assert.doesNotMatch(f.toast, /out of room/);
  // Nothing known at all still reads as a sentence
  assert.equal(B.failure(null, null).lines[0], "This browser couldn't save the latest changes to this case.");
  assert.equal(B.failure(null, null).lines.length, 3);
});

test("the ways out: a backup always, the cloud and History only where they exist", () => {
  assert.deepEqual(B.ways().map(w => w.id), ["backup", "retry"]);
  assert.deepEqual(B.ways({ cloud: true, history: { versions: 4, bytes: 12 * MB } }).map(w => w.id), ["backup", "cloud", "history", "retry"]);
  assert.deepEqual(B.ways({ history: { versions: 0, bytes: 0 } }).map(w => w.id), ["backup", "retry"]);
  const why = can => B.ways(can).find(w => w.id === "history").why;
  assert.equal(why({ history: { versions: 4, bytes: 12 * MB } }), "The 4 earlier versions kept for Undo and History take 12 MB. The case itself isn't changed.");
  assert.equal(why({ history: { versions: 1, bytes: 3 * MB } }), "The earlier version kept for Undo and History takes 3 MB. The case itself isn't changed.");
  assert.equal(why({ history: { versions: 2, bytes: 900 } }), "The 2 earlier versions kept for Undo and History take room. The case itself isn't changed.");
  assert.ok(B.ways({ cloud: true }).every(w => w.label && w.why));
});

test("a warning ahead of time only when room is nearly gone", () => {
  assert.equal(B.lowWarning(B.state({ usage: 300 * MB, quota: 2000 * MB })), "");
  assert.equal(B.lowWarning(null), "");
  assert.equal(B.lowWarning(B.state({ usage: 1960 * MB, quota: 2000 * MB })),
    "This browser is nearly out of room for the case (about 40 MB left of 2 GB). Download a full backup or save to the cloud, so nothing is lost if it fills up.");
});
