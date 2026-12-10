const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/docket-watch");
const Digest = require("../modules/deadline-digest");

test("docket watch: sources, CourtListener entries and RSS items", () => {
  assert.deepStrictEqual(W.parseSource("https://www.courtlistener.com/docket/123/doe-v-acme/"), { kind: "courtlistener", docketId: "123", url: "https://www.courtlistener.com/docket/123/doe-v-acme/" });
  assert.strictEqual(W.parseSource("https://ecf.gand.uscourts.gov/cgi-bin/rss_outside.pl").kind, "rss");
  assert.strictEqual(W.parseSource("https://courts.example.gov/case/55").kind, "link");
  assert.ok(W.parseSource("not a url").error);

  const cl = W.fromCourtListener({ results: [{ id: 9, entry_number: 12, date_filed: "2026-12-09", description: "<p>MOTION to Dismiss</p>",
    recap_documents: [{ description: "Motion", is_available: true, filepath_local: "recap/gov.uscourts.gand.1/12.pdf", page_count: 4 }, { is_available: false }] }] });
  assert.deepStrictEqual(cl[0], { key: "cl-9", number: "12", date: "2026-12-09", text: "MOTION to Dismiss", documents: [{ name: "Motion", url: "https://storage.courtlistener.com/recap/gov.uscourts.gand.1/12.pdf", pages: 4 }] });

  const rss = W.fromRss(`<rss><channel><item><title>1:24-cv-1 Doe v. Acme</title><link>https://ecf.example/doc1/1</link><guid>g1</guid>
    <pubDate>Wed, 09 Dec 2026 15:00:00 GMT</pubDate><description><![CDATA[[Order on Motion to Dismiss] (14)]]></description></item></channel></rss>`);
  assert.strictEqual(rss[0].number, "14");
  assert.strictEqual(rss[0].date, "2026-12-09");
  assert.strictEqual(W.kindOf(rss[0].text), "order");
});

test("docket watch: first check records what's there, later entries get deadlines and go in the digest", () => {
  const c = {};
  assert.strictEqual(W.merge(c, [{ key: "a", number: "1", date: "2026-11-01", text: "COMPLAINT" }], { now: new Date("2026-12-01T00:00:00Z") }).first, true);
  assert.strictEqual(W.unreviewed(c).length, 0);
  const { added } = W.merge(c, [
    { key: "a", number: "1", date: "2026-11-01", text: "COMPLAINT" },
    { key: "b", number: "12", date: "2026-12-09", text: "MOTION to Dismiss by Acme" },
    { key: "c", number: "13", date: "2026-12-09", text: "ORDER: responses due by January 15, 2027." },
    { key: "d", number: "14", date: "2026-12-10", text: "NOTICE of appearance" }
  ], { now: new Date("2026-12-10T00:00:00Z"), state: "GA" });
  assert.deepStrictEqual(added.map(e => [e.key, e.kind, e.deadline?.date || ""]), [["b", "motion", "2027-01-08"], ["c", "order", "2027-01-15"], ["d", "other", ""]]);
  assert.match(added[0].deadline.reason, /Uniform Superior Court Rule 6\.2/);
  c.docketWatch.motionDays = 14;
  assert.strictEqual(W.deadlineFor({ date: "2026-12-09", text: "MOTION to compel" }, { motionDays: 14 }).date, "2026-12-23");
  assert.strictEqual(W.calendarEvents(added[0]).map(e => e.type).join(","), "Filing Date,Deadline");

  const digest = Digest.build(c, { now: new Date("2026-12-10T12:00:00Z") });
  assert.strictEqual(digest.docket.length, 3);
  assert.match(Digest.email([{ caseData: c, digest }]).subject, /3 new docket entries/);

  c.docketWatch.url = "https://www.courtlistener.com/docket/1/x/"; c.docketWatch.kind = "courtlistener";
  assert.strictEqual(W.due(c, Date.parse("2026-12-10T10:00:00Z")), false);
  assert.strictEqual(W.due(c, Date.parse("2026-12-11T01:00:00Z")), true);
});
