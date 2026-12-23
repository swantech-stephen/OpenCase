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

test("there are a handful of demo cases that mix roles, filers and courts", () => {
  assert.ok(entries.length >= 3 && entries.length <= 6);
  const roles = new Set(entries.map(([, d]) => d.data.partyRole));
  const filers = new Set(entries.map(([, d]) => d.data.caseInfo.filingParty));
  const courts = new Set(entries.map(([, d]) => d.data.caseInfo.courtType));
  assert.deepEqual([...roles].sort(), ["DEFENDANT", "PLAINTIFF"]);
  assert.deepEqual([...filers].sort(), ["REPRESENTED", "SELF"]);
  assert.ok(courts.size >= 3);
});

test("list() gives each case a key, name and one-line description", () => {
  const rows = list();
  // The featured case first, then the rest in order
  assert.equal(rows[0].key, DemoFresh.FEATURED);
  assert.ok(DEMO_CASES[DemoFresh.FEATURED]);
  assert.deepEqual(rows.map(r => r.key).sort(), Object.keys(DEMO_CASES).sort());
  assert.deepEqual(rows.slice(1).map(r => r.key), Object.keys(DEMO_CASES).filter(k => k !== DemoFresh.FEATURED));
  for (const row of rows) {
    assert.ok(row.label && row.description, row.key);
    assert.ok(row.description.length < 120 && !row.description.includes("\n"), row.key);
  }
});

for (const [key, demo] of entries) {
  const d = demo.data;

  // A records matter (the farm) is not a lawsuit: no court, no claims, nothing served
  const records = !!d.matterType;

  test(`${key}: case info is complete`, () => {
    assert.equal(d.isSample, true);
    assert.equal(d.stage, "INTAKE");
    if (records) {
      assert.ok(["business", "farm", "personal"].includes(d.matterType));
      for (const f of ["matterName", "county", "filerAddress", "filerPhone", "filerEmail"]) assert.ok(String(d.caseInfo[f]).trim(), f);
      for (const f of ["courtType", "caseNumber", "plaintiff", "defendant", "judge"]) assert.equal(d.caseInfo[f], "", f);
      return;
    }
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
    if (records) { assert.deepEqual([d.counts, d.relief], [[], []]); return; }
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
    if (records) {
      for (const t of d.timeline) { assert.match(t.date, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/); assert.ok(t.event.trim()); assert.equal(t.status, ""); }
      return;
    }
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
      if (records) { assert.deepEqual(d[kind], [], kind); continue; }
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

// The lived-in demo: its everyday records go in through each feature's own module
const DemoLivedIn = require("../modules/demo-lived-in");

test("the featured demo case is furnished with people, damages, notes, a journal, payments, letters and a hearing ahead", () => {
  const now = Date.UTC(2027, 2, 10);   // a Wednesday
  const c = DemoFresh.fresh(DEMO_CASES[DemoFresh.FEATURED].data, now);
  const added = DemoLivedIn.furnish(c, { now });
  assert.deepEqual(added, { people: 4, damages: 2, notes: 4, journal: 3, payments: 4, letters: 3, service: 1, offers: 2, timeCosts: 4, boardElements: 7, boardLinks: 15, boardNotes: 1, hearing: 1 });
  assert.equal(c.demoExtras, undefined);
  // Each is where its feature keeps it, in the shape that feature reads
  assert.deepEqual(require("../modules/people").list(c).map(p => p.role), ["Witness", "Witness", "Witness", "Counsel"]);
  const Damages = require("../modules/damages");
  assert.equal(Damages.totals(c).principal, 100840);
  assert.equal(Damages.state(c).interest.rate, 7);
  assert.equal(require("../modules/testify").list(c).filter(n => n.pinned).length, 1);
  // The journal entries are Testify notes that say when, where and who was there
  const happened = require("../modules/testify").list(c).filter(n => n.at);
  assert.deepEqual(happened.map(n => [n.id, n.where, (n.who || []).length]), [["T5", "Hamelin Market Hall", 1], ["T6", "Hamelin Market Hall", 1], ["T7", undefined, 1]]);
  assert.equal(c.journal, undefined);
  assert.equal(require("../modules/settlement").standing(c).gap, 60000);
  assert.equal(require("../modules/correspondence").list(c).filter(l => l.type === "conference")[0].requests[0], "documentRequests:rfp-piper-2");
  // What Payments flags reads cleanly whether or not a line cites a page
  const flags = require("../modules/payments").flags(c).map(f => f.text);
  assert.ok(flags.some(t => /^Invoice for \$1,000\.00 \(Exhibit 3, Pg 1\) has no matching payment/.test(t)), flags.join(" | "));
  assert.ok(flags.some(t => /^Receipt for \$64\.20 doesn't match/.test(t)), flags.join(" | "));
  // The records' dates moved with the case's: the note about the job is from the day of the job
  const jobDay = new Date(`${c.timeline[1].date} UTC`).toISOString().slice(0, 10);
  assert.equal(require("../modules/testify").list(c)[0].createdAt.slice(0, 10), jobDay);
  assert.equal(happened[0].at.slice(0, 10), jobDay);
  // Every cited exhibit page exists
  const pages = new Set(c.exhibits.flatMap(e => e.pages.map(p => p.pageLabel)));
  for (const cite of JSON.stringify(c).match(/Exhibit \d+, Pg \d+/g)) assert.ok(pages.has(cite), cite);
  // The hearing is ahead of today, on a weekday
  const hearing = require("../modules/hearing-prep").hearings(c, { today: new Date(now).toISOString().slice(0, 10) });
  assert.equal(hearing.length, 1);
  assert.equal(hearing[0].date, "2027-03-30");
  assert.equal(DemoLivedIn.dayAhead(Date.UTC(2027, 2, 10), 3), "2027-03-15");   // a Saturday moves to Monday
  // The case board is filled in: every link named in the list was made, and the proof chart has each status to show
  const CaseBoard = require("../modules/case-board");
  const wanted = require("../modules/demo-cases").DEMO_CASES.piper.data.demoExtras.board;
  assert.equal(added.boardElements, wanted.elements.length);
  assert.equal(added.boardLinks, wanted.links.length, "every link's two ends were found");
  const board = CaseBoard.boardOf(c);
  assert.equal(board.links.filter(l => l.proposed).length, 1, "one link is left as a suggestion to accept");
  assert.equal(board.arrangeOnOpen, "claims");
  const chart = CaseBoard.proofChart(c);
  const statuses = chart.flatMap(count => count.elements.map(e => e.status));
  for (const status of ["admitted", "supported", "disputed", "none"]) assert.ok(statuses.includes(status), `an element that is ${status}`);
  // No two cards on top of each other
  const spots = new Set(board.cards.map(card => `${Math.round(card.x)},${Math.round(card.y)}`));
  assert.equal(spots.size, board.cards.length);

  // A case with no extras is left as it was, and furnishing twice adds nothing
  const plain = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  assert.deepEqual(DemoLivedIn.furnish(plain), {});
  assert.deepEqual(plain, DEMO_CASES.pigs.data);
  assert.deepEqual(DemoLivedIn.furnish(c, { now }), {});
});

test("the farm demo is a records matter, furnished through each records module with its dates ahead", () => {
  const now = Date.UTC(2027, 0, 12);
  const c = DemoFresh.fresh(DEMO_CASES.farm.data, now);
  const added = DemoLivedIn.furnish(c, { now });
  assert.deepEqual(added, { people: 3, notes: 3, payments: 6, renewals: 3, equipment: 3, fields: 3, animals: 3, policies: 1, leases: 1, sales: 5, standPrices: 4, standPosts: 2 });
  assert.equal(c.demoExtras, undefined);
  const MatterType = require("../modules/matter-type");
  assert.equal(MatterType.of(c), "farm");
  assert.equal(MatterType.emptyTitle(c), "MacDonald Family Farm");
  // Everything with a date still to come is after today, and nothing is flagged as late
  const today = new Date(now).toISOString().slice(0, 10);
  const due = require("../modules/deadline-rules").list(c).map(d => d.due);
  assert.ok(due.length >= 6 && due.every(d => d > today), due.join(" "));
  const flags = require("../modules/records-overview").overview(c, { today }).flatMap(a => a.flags);
  assert.ok(flags.length >= 1 && !flags.some(f => /past due|missing|add the/i.test(f)), flags.join(" | "));
  // The rent on the lease is paid, the policy has its declarations page, and the stand's history starts empty
  const lease = c.farmLeases.leases[0];
  assert.equal(lease.rents[0].paid, 90000);
  assert.ok(require("../modules/case-documents").exhibits(c).some(e => e.uid === c.insurancePolicies[0].decUid));
  assert.deepEqual(require("../modules/channel-board").state(c).log, []);
  // Five of the six money lines sort themselves; the permit is left for the person
  assert.equal(require("../modules/expenses").guessAll(c, "farm"), 5);
  assert.deepEqual(require("../modules/payments").state(c).lines.filter(l => !l.category).map(l => l.description), ["County farmers market stall permit"]);
  // Paper behind the money (#1405): the premium's page is kept but not linked, the hay was cash
  const trail = require("../modules/paper-trail").build(c, { year: "2026" });
  assert.deepEqual([trail.lines, trail.backed, trail.bare.map(b => b.match && b.match.cite)], [6, 4, ["Exhibit 4, Pg 1", null]]);
});
