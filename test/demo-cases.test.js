// Run with: npm test
// The demo cases must have the shape the app expects from a loaded case, and stay small and obviously fictional.
const test = require("node:test");
const assert = require("node:assert/strict");
const { DEMO_CASES, list } = require("../modules/demo-cases");
const M = require("../modules/exhibit-metadata");

const STATUSES = ["Pending", "Admitted", "Denied", "Objection"];
const COURTS = ["Magistrate Court", "State Court", "Superior Court"];
const entries = Object.entries(DEMO_CASES);
const CITATION = /#\[(Exhibit \d+), Pg (\d+)\]/g;

test("there are three or four demo cases that mix roles, filers and courts", () => {
  assert.ok(entries.length >= 3 && entries.length <= 4);
  const roles = new Set(entries.map(([, d]) => d.data.partyRole));
  const filers = new Set(entries.map(([, d]) => d.data.caseInfo.filingParty));
  const courts = new Set(entries.map(([, d]) => d.data.caseInfo.courtType));
  assert.deepEqual([...roles].sort(), ["DEFENDANT", "PLAINTIFF"]);
  assert.deepEqual([...filers].sort(), ["REPRESENTED", "SELF"]);
  assert.ok(courts.size >= 3);
});

test("list() gives each case a key, name and one-line description", () => {
  const rows = list();
  assert.deepEqual(rows.map(r => r.key), Object.keys(DEMO_CASES));
  for (const row of rows) {
    assert.ok(row.label && row.description, row.key);
    assert.ok(row.description.length < 120 && !row.description.includes("\n"), row.key);
  }
});

for (const [key, demo] of entries) {
  const d = demo.data;

  test(`${key}: case info is complete`, () => {
    assert.equal(d.isSample, true);
    assert.equal(d.stage, "INTAKE");
    assert.ok(["PLAINTIFF", "DEFENDANT"].includes(d.partyRole));
    const info = d.caseInfo;
    assert.ok(COURTS.includes(info.courtType));
    for (const f of ["county", "caseNumber", "plaintiff", "defendant", "filerAddress", "filerPhone", "filerEmail", "serveOnName", "serveOnAddress"]) {
      assert.ok(String(info[f]).trim(), f);
    }
    if (info.filingParty === "REPRESENTED") {
      for (const f of ["counselName", "counselBarNumber", "counselFirm"]) assert.ok(info[f], f);
    } else {
      assert.equal(info.filingParty, "SELF");
      for (const f of ["counselName", "counselBarNumber", "counselFirm"]) assert.equal(info[f], "", f);
    }
  });

  test(`${key}: everything is obviously fictional`, () => {
    const info = d.caseInfo;
    assert.match(info.filerEmail, /@example\.com$/);
    assert.match(info.filerPhone, /^\(404\) 555-01\d\d$/);
    assert.equal(info.counselBarNumber === "" || info.counselBarNumber === "000000", true);
    const text = JSON.stringify(d).replace(/data:image[^"]*/g, "");
    const emails = text.match(/[\w.+-]+@[\w.-]+/g) || [];
    for (const e of emails) assert.match(e, /@example\.com$/, e);
    const phones = text.match(/\(\d{3}\) \d{3}-\d{4}/g) || [];
    for (const p of phones) assert.match(p, /^\(404\) 555-01\d\d$/, p);
  });

  test(`${key}: counts have ids, titles and descriptions, with some answers`, () => {
    assert.ok(Array.isArray(d.counts) && d.counts.length >= 2);
    const ids = new Set();
    for (const c of d.counts) {
      assert.ok(c.id && !ids.has(c.id), c.id);
      ids.add(c.id);
      assert.ok(c.title.trim() && c.description.trim());
      assert.equal(typeof c.answer, "string");
    }
    assert.ok(d.counts.some(c => c.answer.trim()), "at least one answered count");
    assert.ok(Array.isArray(d.relief) && d.relief.length > 0);
  });

  test(`${key}: timeline is dated with a mix of valid statuses`, () => {
    assert.ok(d.timeline.length >= 5);
    for (const t of d.timeline) {
      assert.ok(STATUSES.includes(t.status), t.status);
      assert.match(t.date, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
      assert.ok(t.event.trim());
      assert.equal(typeof t.response, "string");
      if (t.status !== "Pending") assert.ok(t.response.trim(), "answered events say how");
    }
    const used = new Set(d.timeline.map(t => t.status));
    assert.ok(used.size >= 3, "mixed admission statuses");
    assert.ok(used.has("Pending"));
  });

  test(`${key}: discovery items have ids and text`, () => {
    for (const kind of ["interrogatories", "documentRequests"]) {
      assert.ok(d[kind].length >= 2, kind);
      const ids = new Set();
      for (const it of d[kind]) {
        assert.ok(it.id && !ids.has(it.id));
        ids.add(it.id);
        assert.ok(it.text.trim());
        assert.equal(typeof it.response, "string");
      }
    }
  });

  test(`${key}: exhibits are numbered in order and every citation points at a real page`, () => {
    assert.ok(d.exhibits.length >= 3);
    const pageLabels = new Set();
    d.exhibits.forEach((ex, i) => {
      assert.equal(ex.id, `Exhibit ${i + 1}`);
      assert.ok(ex.userDescription.trim());
      assert.ok(ex.pages.length >= 1);
      ex.pages.forEach((pg, j) => {
        assert.equal(pg.pageLabel, `${ex.id}, Pg ${j + 1}`);
        assert.ok(pg.sourceFile);
        assert.ok(pg.rawText.trim(), "text or a description for every page");
        if (pg.imageBase64 !== null) assert.match(pg.imageBase64, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
        pageLabels.add(pg.pageLabel);
      });
    });
    const texts = [...d.timeline.map(t => t.event), ...d.counts.map(c => c.description + c.answer)];
    for (const text of texts) {
      for (const m of text.matchAll(CITATION)) assert.ok(pageLabels.has(`${m[1]}, Pg ${m[2]}`), m[0]);
    }
    assert.ok(d.exhibits.some(ex => ex.pages.some(pg => pg.imageBase64)), "at least one image exhibit");
  });

  test(`${key}: exhibit metadata records can be displayed`, () => {
    for (const ex of d.exhibits.filter(e => e.metadata)) {
      for (const record of ex.metadata) {
        assert.equal(record.originalId, "");
        const { rows } = M.describe(record);
        assert.ok(rows.some(r => r.label === "Date taken"));
        assert.ok(rows.some(r => r.label === "Dimensions"));
      }
    }
  });

  test(`${key}: loading is quick (small and cloneable)`, () => {
    const json = JSON.stringify(d);
    assert.ok(json.length < 30000, `${json.length} bytes`);
    assert.deepEqual(structuredClone(d), d);
  });

  test(`${key}: an answer document, if present, has pages in the app's shape`, () => {
    if (!d.answer) return;
    assert.equal(d.answer.id, "Answer");
    d.answer.pages.forEach((pg, i) => {
      assert.equal(pg.pageLabel, `Answer, Pg ${i + 1}`);
      assert.ok(pg.rawText.trim());
    });
  });
}
