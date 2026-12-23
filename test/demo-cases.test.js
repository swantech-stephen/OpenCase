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

// Keeping the demo current: a demo case's dates move up to today, so it never opens on overdue deadlines
const DemoFresh = require("../modules/demo-cases");
const DAY = 86400000;
const datesIn = data => {
  // Line breaks become spaces, so a date at the start of a line is seen
  const text = JSON.stringify(data).replace(/\\n/g, " "), M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return [...[...text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)].map(m => Date.UTC(+m[1], +m[2] - 1, +m[3])),
    ...[...text.matchAll(/\b([A-Z][a-z]{2,8}) (\d{1,2}), (20\d\d)\b/g)].filter(m => M.includes(m[1].slice(0, 3))).map(m => Date.UTC(+m[3], M.indexOf(m[1].slice(0, 3)), +m[2]))];
};

test("a fresh demo case: its latest date is one to two weeks before today, whenever today is", () => {
  for (const now of [Date.UTC(2026, 11, 23), Date.UTC(2027, 1, 28), Date.UTC(2028, 1, 29), Date.UTC(2031, 6, 4, 23, 59)]) {
    for (const [key, demo] of Object.entries(DemoFresh.DEMO_CASES)) {
      const latest = Math.max(...datesIn(DemoFresh.fresh(demo.data, now)));
      const ago = (now - latest) / DAY;
      assert.ok(ago >= DemoFresh.FRESH_DAYS_AGO && ago < DemoFresh.FRESH_DAYS_AGO + 8, `${key} at ${new Date(now).toISOString()}: latest date is ${ago} days ago`);
    }
  }
});

test("every date moves by the same whole number of weeks, so weekdays and the gaps between dates hold", () => {
  const before = DemoFresh.DEMO_CASES.pigs.data, after = DemoFresh.fresh(before, Date.UTC(2027, 2, 10));
  const a = datesIn(before), b = datesIn(after);
  assert.equal(a.length, b.length);
  const shift = b[0] - a[0];
  assert.ok(shift > 0 && shift % (7 * DAY) === 0);
  assert.ok(a.every((t, i) => b[i] - t === shift));
  // The chronology keeps its short dates, sentences their long ones, and a date with no year of its own moves too
  assert.ok(after.timeline.every(e => /^[A-Z][a-z]{2} \d{1,2}, 20\d\d$/.test(e.date)), after.timeline.map(e => e.date).join(" | "));
  assert.match(after.counts[0].description, /^On (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d\d, Defendant destroyed the straw house/);
  assert.doesNotMatch(JSON.stringify(after), /April 1 and/);
  // A date at the start of a line on a receipt moves too
  assert.doesNotMatch(after.exhibits[0].pages[0].rawText, /March 28, 2026/);
  assert.match(after.exhibits[3].pages[0].rawText, /^[A-Z][a-z]+ \d{1,2}, 20\d\d\n\nUlric Wolfe/);
  // The caption drawn inside a picture, and the photo's own record, move with the rest
  const drawn = d => decodeURIComponent(d.exhibits[1].pages[0].imageBase64).match(/Lot 1, Meadow Lane, ([A-Z][a-z]+ \d{1,2}, 20\d\d)/)[1];
  assert.equal(drawn(before), "April 6, 2026");
  assert.ok(after.exhibits[1].userDescription.includes(drawn(after)), drawn(after));
  assert.equal(new Date(after.exhibits[1].metadata[0].file.lastModified) - new Date(before.exhibits[1].metadata[0].file.lastModified), shift);
  // Nothing but dates changed
  const strip = d => JSON.stringify(d).replace(/data:image\/svg[^"]*/g, "IMG").replace(/\\n/g, " ").replace(/20\d\d-\d\d-\d\d/g, "D").replace(/\b[A-Z][a-z]{2,8}\.? \d{1,2}(, 20\d\d)?/g, "D");
  assert.equal(strip(after), strip(before));
});

test("a demo case that is already recent, or has no dates, comes back as a copy and the original is never changed", () => {
  const data = DemoFresh.DEMO_CASES.pigs.data, was = JSON.stringify(data);
  const same = DemoFresh.fresh(data, Date.UTC(2026, 9, 20));
  assert.deepEqual(same, data);
  assert.notEqual(same, data);
  DemoFresh.fresh(data, Date.UTC(2029, 0, 1));
  assert.equal(JSON.stringify(data), was);
  assert.deepEqual(DemoFresh.fresh({ caseInfo: { plaintiff: "A" }, timeline: [] }), { caseInfo: { plaintiff: "A" }, timeline: [] });
});
