// The case map (issue #215): chronology facts with a place, and photos and videos with GPS in their metadata, in
// date order, with distances and travel times between them, and a check for photos whose place or time doesn't
// match the fact that cites them. Places come from StoryExport (a fact's Location, or the GPS of the photo it
// cites); nothing is looked up online. Pure logic shared by the browser and the tests.
//
//   CaseMap.points(caseData)            -> [{ id, kind: "fact" | "photo", ref, label, title, date, time, lat, lon, ... }]
//   CaseMap.distanceKm(a, b), CaseMap.travel(km) -> { walk, drive } in minutes
//   CaseMap.mismatches(caseData, opts)  -> [{ fact, photo, km, hours, problems: [...] }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseMap = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const story = () => (isNode ? require("./story-export") : self.StoryExport);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const ref = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const clean = s => str(s).replace(/#\[[^\]]*\]|§\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").replace(/\s+/g, " ").trim();

  /** Milliseconds for a date ("2026-03-03", "March 3, 2026", an ISO time), or NaN */
  function timeOf(date) {
    const s = str(date).trim();
    if (!s) return NaN;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12);   // a bare day counts as its midday
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : NaN;
  }

  const metaOf = ex => {
    const records = Array.isArray(ex && ex.metadata) ? ex.metadata : [];
    for (let i = records.length - 1; i >= 0; i--) if (records[i] && records[i].fields && records[i].fields.dateTaken) return records[i].fields;
    return records.length ? (records[records.length - 1].fields || {}) : {};
  };

  function points(caseData) {
    const out = [];
    (Array.isArray(caseData.timeline) ? caseData.timeline : []).forEach((e, i) => {
      if (!e || typeof e !== "object") return;
      const at = story().eventLocation(e, caseData);
      if (!at) return;
      out.push({ id: `fact-${i + 1}`, kind: "fact", ref: `Fact ${i + 1}`, index: i, label: `Fact ${i + 1}`, title: clip(clean(e.event), 160), date: str(e.date), time: timeOf(e.date), lat: at.lat, lon: at.lon, source: at.source, exhibit: at.exhibit || "" });
    });
    docs().exhibits(caseData).forEach((ex, i) => {
      const gps = story().exhibitGps(ex);
      if (!gps) return;
      const f = metaOf(ex);
      const media = (ex.pages || []).some(p => p && p.media && p.media.kind === "video") ? "video" : "photo";
      out.push({ id: `ex-${i}`, kind: "photo", media, ref: ex.id || `Exhibit ${i + 1}`, index: i, label: ex.id || `Exhibit ${i + 1}`, title: clip(ex.userDescription || ex.description || ex.sourceFile, 160), date: str(f.dateTaken), time: timeOf(f.dateTaken), lat: gps.lat, lon: gps.lon });
    });
    // In date order; undated last, in the case's order
    return out.map((p, n) => ({ p, n })).sort((a, b) => {
      const ta = Number.isFinite(a.p.time) ? a.p.time : Infinity, tb = Number.isFinite(b.p.time) ? b.p.time : Infinity;
      return ta - tb || a.n - b.n;
    }).map(x => x.p);
  }

  function distanceKm(a, b) {
    const rad = d => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /** Rough travel minutes in a straight line: walking at 5 km/h, driving at 50 km/h on roads ~1.3× longer */
  function travel(km) {
    return { walk: Math.round((km / 5) * 60), drive: Math.round(((km * 1.3) / 50) * 60) };
  }

  const fmtKm = km => (km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km (${(km * 0.621371).toFixed(km < 10 ? 1 : 0)} mi)`);
  const fmtMin = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

  /**
   * Photos whose GPS or time doesn't fit the fact citing them: taken more than maxKm from the fact's own Location,
   * or more than maxHours from the fact's date.
   */
  function mismatches(caseData, { maxKm = 1, maxHours = 36 } = {}) {
    const exhibits = docs().exhibits(caseData);
    const out = [];
    (Array.isArray(caseData.timeline) ? caseData.timeline : []).forEach((e, i) => {
      if (!e || typeof e !== "object") return;
      const own = story().parseLocation(e.location);
      const factTime = timeOf(e.date);
      const seen = new Set();
      for (const m of str(e.event).matchAll(/#\[([^\]]+)\]/g)) {
        const target = ref().resolve(caseData, m[1]);
        if (!target || target.kind !== "exhibit" || seen.has(target.index)) continue;
        seen.add(target.index);
        const ex = exhibits[target.index];
        const gps = story().exhibitGps(ex);
        const taken = timeOf(metaOf(ex).dateTaken);
        const problems = [];
        let km = null, hours = null;
        if (own && gps) {
          km = distanceKm(own, gps);
          if (km > maxKm) problems.push(`taken ${fmtKm(km)} from the fact's location`);
        }
        if (Number.isFinite(factTime) && Number.isFinite(taken)) {
          hours = Math.abs(taken - factTime) / 3600000;
          if (hours > maxHours) problems.push(`taken ${hours >= 48 ? `${Math.round(hours / 24)} days` : `${Math.round(hours)} hours`} ${taken < factTime ? "before" : "after"} the fact's date`);
        }
        if (problems.length) out.push({ fact: `Fact ${i + 1}`, factIndex: i, photo: ex.id || `Exhibit ${target.index + 1}`, photoIndex: target.index, km, hours, problems });
      }
    });
    return out;
  }

  return { points, timeOf, distanceKm, travel, fmtKm, fmtMin, mismatches };
});
