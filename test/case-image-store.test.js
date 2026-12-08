// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const Store = require("../modules/case-image-store");
const CaseHash = require("../modules/case-hash");

const image = (n) => `data:image/jpeg;base64,${String(n).repeat(3000)}`;

function bigCase() {
  return {
    caseInfo: { plaintiff: "A" },
    documents: [
      { id: "Exhibit 1", tags: ["evidence"], pages: [{ pageLabel: "Exhibit 1, Pg 1", rawText: "text", imageBase64: image(1) }, { pageLabel: "Exhibit 1, Pg 2", imageBase64: image(2) }] },
      { id: "Exhibit 2", tags: ["evidence"], pages: [{ pageLabel: "Exhibit 2, Pg 1", imageBase64: image(1) }] },
      { id: "Answer", tags: ["answer"], pages: [{ pageLabel: "Answer, Pg 1", imageBase64: "data:image/png;base64,small" }] }
    ],
    clerkDocs: [{ name: "Filed", pages: [{ imageBase64: image(3) }] }],
    timeline: [{ event: "x", imageBase64: "not a data url ".repeat(500) }]
  };
}

test("images go to their own store, once each, and the record keeps a reference", () => {
  const data = bigCase();
  const before = JSON.stringify(data);
  const { record, images } = Store.split(data, CaseHash.contentId);
  assert.equal(JSON.stringify(data), before, "the case itself is not changed");
  assert.equal(images.size, 3, "the same image on two pages is stored once");
  const p = record.documents[0].pages[0].imageBase64;
  assert.ok(Store.isRef(p));
  assert.equal(record.documents[1].pages[0].imageBase64, p);
  assert.equal(images.get(p), image(1));
  // Small images and strings that aren't data URLs stay in the record
  assert.equal(record.documents[2].pages[0].imageBase64, "data:image/png;base64,small");
  assert.equal(record.timeline[0].imageBase64, data.timeline[0].imageBase64);
  // Images anywhere in the case, not only in documents
  assert.ok(Store.isRef(record.clerkDocs[0].pages[0].imageBase64));
  assert.ok(JSON.stringify(record).length < 2000 + data.timeline[0].imageBase64.length);
});

test("join puts the images back so the case is exactly as it was", () => {
  const data = bigCase();
  const { record, images } = Store.split(data, CaseHash.contentId);
  assert.deepEqual(Store.refsIn(record).sort(), [...images.keys()].sort());
  assert.equal(Store.join(record, ref => images.get(ref)), 0);
  assert.deepEqual(record, data);
});

test("a missing image drops only that image and is counted", () => {
  const { record, images } = Store.split(bigCase(), CaseHash.contentId);
  const lost = record.documents[0].pages[1].imageBase64;
  const missing = Store.join(record, ref => (ref === lost ? undefined : images.get(ref)));
  assert.equal(missing, 1);
  assert.equal("imageBase64" in record.documents[0].pages[1], false);
  assert.equal(record.documents[0].pages[1].pageLabel, "Exhibit 1, Pg 2");
  assert.equal(record.documents[0].pages[0].imageBase64, image(1));
});

test("a record saved before images were stored apart has no references and joins to itself", () => {
  const old = bigCase();
  assert.deepEqual(Store.refsIn(old), []);
  const copy = JSON.parse(JSON.stringify(old));
  assert.equal(Store.join(copy, () => undefined), 0);
  assert.deepEqual(copy, old);
});

test("the same image always gets the same reference; a changed image a new one", () => {
  const a = Store.split(bigCase(), CaseHash.contentId).record.documents[0].pages[0].imageBase64;
  const b = Store.split(bigCase(), CaseHash.contentId).record.documents[0].pages[0].imageBase64;
  assert.equal(a, b);
  const changed = bigCase();
  changed.documents[0].pages[0].imageBase64 = image(9);
  assert.notEqual(Store.split(changed, CaseHash.contentId).record.documents[0].pages[0].imageBase64, a);
});
