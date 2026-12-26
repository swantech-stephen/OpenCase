// Location history (issue #351): reads Google Takeout location history (Records.json, Semantic Location History,
// the phone's Timeline export) and GPX/KML tracks into visits (a place and a time span), keeps the ones in the dates
// chosen, turns chosen visits into chronology facts that cite the export, and flags facts whose place disagrees with
// where the history puts you that day. Pure logic shared by the browser and the tests; nothing is looked up online.
//
//   LocationHistory.parse(text, fileName)  -> { format, visits: [{ start, end, lat, lon, name, address }] }
//   LocationHistory.inRange(visits, { from, to }), LocationHistory.pages(visits) -> one text page per day
//   LocationHistory.toFact(visit, exhibitId)   -> a chronology fact citing the export's page for that day
//   LocationHistory.all(caseData)               -> every imported visit, with its exhibit (stored on ex.locationHistory)
//   LocationHistory.conflicts(caseData, { maxKm }) -> [{ factIndex, fact, nearest, km, visits, text }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LocationHistory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const NOTE = "Location history shows where a phone reported being, not who was holding it. Check it against the other evidence before you rely on it.";
  const MAX_VISITS = 5000;
  const str = v => (v == null ? "" : String(v));
  const round = n => Math.round(n * 1e6) / 1e6;
  const valid = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  const e7 = (o, a, b) => (o && Number.isFinite(o[a]) && Number.isFinite(o[b]) ? { lat: o[a] / 1e7, lon: o[b] / 1e7 } : null);
  /** "33.7490°, -84.3880°", "geo:33.749,-84.388" or "33.749,-84.388" */
  function latLng(s) {
    const m = /(-?\d{1,3}(?:\.\d+)?)°?\s*,\s*(-?\d{1,3}(?:\.\d+)?)/.exec(str(s));
    return m && valid(+m[1], +m[2]) ? { lat: +m[1], lon: +m[2] } : null;
  }
  /** An ISO time, kept as written (with its offset) so the day shown is the phone's local day; "" if unreadable */
  function iso(t) {
    if (t == null || t === "") return "";
    if (/^\d{10,13}$/.test(str(t))) return new Date(Number(t)).toISOString();
    return Number.isFinite(Date.parse(t)) ? str(t) : "";
  }
  const ms = t => Date.parse(t);
  function distanceKm(a, b) {
    const rad = d => (d * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const visit = (start, end, at, name = "", address = "") => (at && valid(at.lat, at.lon) && iso(start)
    ? { start: iso(start), end: iso(end) || iso(start), lat: round(at.lat), lon: round(at.lon), name: str(name).trim(), address: str(address).replace(/\s+/g, " ").trim() } : null);

  /** Raw points (time, lat, lon) grouped into stays: within radiusM of where the stay began, for at least minMinutes */
  function stays(points, { radiusM = 150, minMinutes = 10 } = {}) {
    const pts = points.filter(p => p && valid(p.lat, p.lon) && Number.isFinite(ms(p.time))).sort((a, b) => ms(a.time) - ms(b.time));
    const out = [];
    let group = [];
    const close = () => {
      if (group.length && ms(group[group.length - 1].time) - ms(group[0].time) >= minMinutes * 60000) {
        const lat = group.reduce((s, p) => s + p.lat, 0) / group.length, lon = group.reduce((s, p) => s + p.lon, 0) / group.length;
        out.push(visit(group[0].time, group[group.length - 1].time, { lat, lon }));
      }
      group = [];
    };
    for (const p of pts) {
      if (group.length && distanceKm(group[0], p) * 1000 > radiusM) close();
      group.push(p);
    }
    close();
    return out.filter(Boolean);
  }

  function fromJson(data) {
    const visits = [], points = [];
    // Records.json (Takeout, older phones): raw points
    if (Array.isArray(data?.locations)) {
      for (const l of data.locations) { const at = e7(l, "latitudeE7", "longitudeE7"); if (at) points.push({ ...at, time: iso(l.timestamp || l.timestampMs) }); }
      return { format: "Google location history (Records.json)", visits: stays(points) };
    }
    // Semantic Location History (Takeout, one file per month)
    if (Array.isArray(data?.timelineObjects)) {
      for (const o of data.timelineObjects) {
        const pv = o && o.placeVisit;
        if (!pv) continue;
        const loc = pv.location || {};
        const v = visit(pv.duration?.startTimestamp || pv.duration?.startTimestampMs, pv.duration?.endTimestamp || pv.duration?.endTimestampMs, e7(loc, "latitudeE7", "longitudeE7") || e7(pv.centerLatE7 != null ? { a: pv.centerLatE7, b: pv.centerLngE7 } : null, "a", "b"), loc.name, loc.address);
        if (v) visits.push(v);
      }
      return { format: "Google Semantic Location History", visits };
    }
    // Timeline export from the phone (Android: semanticSegments; iPhone: an array of segments)
    const segments = Array.isArray(data?.semanticSegments) ? data.semanticSegments : Array.isArray(data) ? data : null;
    if (segments) {
      for (const s of segments) {
        if (!s || !s.visit) {
          for (const p of (s && s.timelinePath) || []) {
            const at = latLng(p.point);
            const time = p.time || (s.startTime && p.durationMinutesOffsetFromStartTime != null ? new Date(ms(s.startTime) + 60000 * Number(p.durationMinutesOffsetFromStartTime)).toISOString() : "");
            if (at && time) points.push({ ...at, time: iso(time) });
          }
          continue;
        }
        const top = s.visit.topCandidate || {};
        const v = visit(s.startTime, s.endTime, latLng(top.placeLocation?.latLng || top.placeLocation), top.semanticType && !/unknown/i.test(top.semanticType) ? top.semanticType.toLowerCase().replace(/_/g, " ") : "");
        if (v) visits.push(v);
      }
      for (const r of Array.isArray(data?.rawSignals) ? data.rawSignals : []) {
        const at = latLng(r.position?.LatLng);
        if (at && r.position.timestamp) points.push({ ...at, time: iso(r.position.timestamp) });
      }
      // Paths and raw signals only fill the hours the visits don't cover
      const covered = t => visits.some(v => ms(v.start) <= ms(t.start) && ms(t.end) <= ms(v.end));
      return { format: "Google Maps Timeline (exported from the phone)", visits: visits.concat(stays(points).filter(t => !covered(t))) };
    }
    return null;
  }

  function fromXml(text) {
    const attr = (tag, name) => { const m = new RegExp(`${name}\\s*=\\s*["']([^"']+)`).exec(tag); return m ? Number(m[1]) : NaN; };
    const inner = (block, name) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : ""; };
    if (/<gpx[\s>]/i.test(text)) {
      const points = [], visits = [];
      for (const m of text.matchAll(/<(trkpt|wpt)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
        const at = { lat: attr(m[2], "lat"), lon: attr(m[2], "lon") }, time = iso(inner(m[3], "time"));
        if (!valid(at.lat, at.lon) || !time) continue;
        if (m[1].toLowerCase() === "wpt") { const v = visit(time, time, at, inner(m[3], "name"), inner(m[3], "desc")); if (v) visits.push(v); }
        else points.push({ ...at, time });
      }
      return { format: "GPX track", visits: visits.concat(stays(points)) };
    }
    if (/<kml[\s>]/i.test(text)) {
      const visits = [];
      for (const m of text.matchAll(/<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi)) {
        const c = /<coordinates>\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/i.exec(m[1]);
        if (!c) continue;
        const v = visit(inner(m[1], "begin") || inner(m[1], "when"), inner(m[1], "end"), { lat: +c[2], lon: +c[1] }, inner(m[1], "name"), inner(m[1], "address"));
        if (v) visits.push(v);
      }
      return { format: "KML (Google Timeline)", visits };
    }
    return null;
  }

  function parse(text, fileName = "") {
    const s = str(text).replace(/^﻿/, "").trim();
    let out = null;
    if (/^[[{]/.test(s)) { try { out = fromJson(JSON.parse(s)); } catch { out = null; } }
    else if (s.startsWith("<")) out = fromXml(s);
    if (!out) throw new Error(`${fileName || "This file"} isn't a location history SuperSuit can read. Use Google Takeout's Location History (Records.json or a Semantic Location History month), the Timeline export from Google Maps on the phone, or a GPX or KML file.`);
    const seen = new Set();
    out.visits = out.visits.filter(v => { const k = `${v.start}|${v.lat}|${v.lon}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => ms(a.start) - ms(b.start));
    return out;
  }

  // A visit is kept as a moment (UTC). Its day and its time of day are shown on this computer's clock, the same
  // clock a fact's "2025-03-01T18:30" is written in; cutting the UTC text gave the next day all evening in the US.
  // A time written with its own offset (08:00-05:00) is the clock where the phone was, and one with no zone is
  // already local: both are kept as written.
  const p2 = n => String(n).padStart(2, "0");
  const local = t => { const s = str(t); if (!/T.*Z$/.test(s)) return null; const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; };
  const dayOf = t => { const d = local(t); return d ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : str(t).slice(0, 10); };
  const timeOfDay = t => { const d = local(t); if (d) return `${p2(d.getHours())}:${p2(d.getMinutes())}`; const m = /T(\d{2}:\d{2})/.exec(str(t)); return m ? m[1] : ""; };
  const placeOf = v => v.name || v.address ? [v.name, v.address].filter(Boolean).join(", ") : `${v.lat}, ${v.lon}`;
  const spanOf = v => { const a = timeOfDay(v.start), b = timeOfDay(v.end); return a && b && a !== b ? `${a}–${b}` : a; };

  function inRange(visits, { from = "", to = "", search = "" } = {}) {
    const q = str(search).trim().toLowerCase();
    return visits.filter(v => (!from || dayOf(v.end) >= from) && (!to || dayOf(v.start) <= to) && (!q || `${v.name} ${v.address}`.toLowerCase().includes(q))).slice(0, MAX_VISITS);
  }

  /** One text page per day; each visit gets the page number it is listed on */
  function pages(visits, fileName = "") {
    const days = new Map();
    visits.forEach(v => { if (!days.has(dayOf(v.start))) days.set(dayOf(v.start), []); days.get(dayOf(v.start)).push(v); });
    const out = [];
    for (const [day, list] of days) {
      list.forEach(v => { v.page = out.length + 1; });
      out.push(`Location history${fileName ? ` (${fileName})` : ""}: ${day}\n\n${list.map(v => `${spanOf(v) || "(no time)"}  ${placeOf(v)}  [${v.lat}, ${v.lon}]`).join("\n")}`);
    }
    return out;
  }

  function toFact(v, exhibitId) {
    const span = spanOf(v);
    return {
      date: dayOf(v.start),
      event: `Location history puts the phone at ${placeOf(v)}${span ? ` (${span})` : ""}. #[${exhibitId}${v.page ? `, Pg ${v.page}` : ""}]`,
      location: `${v.lat}, ${v.lon}`,
      status: "Pending"
    };
  }

  /** Every imported visit, each with the exhibit it came from: { ...visit, exhibit, exhibitIndex } */
  function all(caseData) {
    const docs = typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs;
    return docs.exhibits(caseData).flatMap((ex, i) => (ex && ex.locationHistory && Array.isArray(ex.locationHistory.visits) ? ex.locationHistory.visits.map(v => ({ ...v, exhibit: ex.id || `Exhibit ${i + 1}`, exhibitIndex: i })) : []));
  }

  /** Facts with a Location whose day (or hour, if the fact has a time) the history places somewhere else */
  function conflicts(caseData, { maxKm = 1 } = {}) {
    const visits = all(caseData);
    if (!visits.length) return [];
    const story = typeof module === "object" && module.exports ? require("./story-export") : self.StoryExport;
    const out = [];
    (Array.isArray(caseData.timeline) ? caseData.timeline : []).forEach((e, i) => {
      if (!e || typeof e !== "object") return;
      const at = story.parseLocation(e.location);
      const day = dayOf(e.date);
      if (!at || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      const t = /T\d{2}:\d{2}/.test(str(e.date)) ? ms(e.date) : NaN;
      const near = visits.filter(v => (Number.isFinite(t) ? ms(v.start) - 3600000 <= t && t <= ms(v.end) + 3600000 : dayOf(v.start) === day || dayOf(v.end) === day));
      if (!near.length) return;
      const scored = near.map(v => ({ v, km: distanceKm(at, v) })).sort((a, b) => a.km - b.km);
      if (scored[0].km <= maxKm) return;
      out.push({ factIndex: i, fact: `Fact ${i + 1}`, km: scored[0].km, nearest: scored[0].v, visits: near.length,
        text: `the history ${Number.isFinite(t) ? "around that time" : "that day"} shows ${placeOf(scored[0].v)}${spanOf(scored[0].v) ? ` (${spanOf(scored[0].v)})` : ""}, ${scored[0].km < 10 ? scored[0].km.toFixed(1) : Math.round(scored[0].km)} km from the fact's Location` });
    });
    return out;
  }

  return { NOTE, MAX_VISITS, parse, all, stays, latLng, inRange, pages, toFact, conflicts, placeOf, spanOf, dayOf, distanceKm };
});
