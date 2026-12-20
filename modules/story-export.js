// Exports the chronology as a story for God's Eye View, the open-source 3D globe (issue #83):
// a Director scene file (scene.json, document version 7) with one camera shot per chronology event.
// The globe needs a place for each shot. An event's place is, in order:
//   1. its own Location (coordinates, or a pasted Google Maps link), or
//   2. the GPS position of the first photo exhibit it cites, from the photo's metadata.
// Events with neither reuse the place of the nearest earlier event (or the first later one), so every
// event is in the story. Nothing is looked up online. No DOM code: shared with the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StoryExport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SCENE_DOCUMENT_VERSION = 7;
  const MAX_TITLE = 4096;
  const CAMERA = { alt: 1500, heading: 0, pitch: -45, roll: 0, altitudeReference: "ellipsoid" };
  const SHOT_SECONDS = 4;
  const HOLD_SECONDS = 3;

  const isNode = typeof module === "object" && module.exports;
  const exhibitRef = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const caseDocs = () => (isNode ? require("./case-documents") : self.CaseDocs);

  const valid = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  const round = n => Math.round(n * 1e6) / 1e6;

  /**
   * { lat, lon } from what a user types or pastes as a location, or null:
   * "33.7490, -84.3880", "33.7490 -84.3880", or a Google Maps link (…/@33.749,-84.388,15z, ?q=33.749,-84.388,
   * ll=…, query=…, or the !3d…!4d… form of a place link).
   */
  function parseLocation(text) {
    const s = String(text || "").trim();
    if (!s) return null;
    const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
    const patterns = [
      new RegExp(`!3d${num}!4d${num}`),
      new RegExp(`@${num},\\s*${num}`),
      new RegExp(`[?&](?:q|query|ll|center|destination)=${num}(?:,|%2C)\\s*${num}`, "i"),
      new RegExp(`^${num}\\s*[,\\s]\\s*${num}$`),
    ];
    for (const re of patterns) {
      const m = s.match(re);
      if (m && valid(Number(m[1]), Number(m[2]))) return { lat: round(Number(m[1])), lon: round(Number(m[2])) };
    }
    return null;
  }

  /** GPS { lat, lon } from an exhibit's metadata records (the newest one with a position), or null */
  function exhibitGps(exhibit) {
    const records = Array.isArray(exhibit?.metadata) ? exhibit.metadata : [];
    for (let i = records.length - 1; i >= 0; i--) {
      const gps = records[i]?.fields?.gps;
      if (gps && valid(Number(gps.latitude), Number(gps.longitude))) return { lat: round(Number(gps.latitude)), lon: round(Number(gps.longitude)) };
    }
    return null;
  }

  /** Where an event happened: { lat, lon, source: "manual" | "photo", exhibit? }, or null */
  function eventLocation(event, caseData) {
    const manual = parseLocation(event?.location);
    if (manual) return { ...manual, source: "manual" };
    const exhibits = caseDocs().exhibits(caseData);
    for (const m of String(event?.event || "").matchAll(/#\[([^\]]+)\]/g)) {
      const target = exhibitRef().resolve(caseData, m[1]);
      if (target?.kind !== "exhibit") continue;
      const gps = exhibitGps(exhibits[target.index]);
      if (gps) return { ...gps, source: "photo", exhibit: exhibits[target.index].id };
    }
    return null;
  }

  /** The event's text without exhibit citations and law references, for a shot title */
  const cleanText = text => String(text || "").replace(/#\[[^\]]*\]|§\[[^\]]*\]/g, "").replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim();

  function shotTitle(event) {
    const date = String(event?.date || "").trim();
    const text = cleanText(event?.event);
    const title = date && text ? `${date} — ${text}` : date || text || "Event";
    return title.length > MAX_TITLE ? title.slice(0, MAX_TITLE - 1) + "…" : title;
  }

  function caseTitle(caseData) {
    const info = caseData?.caseInfo || {};
    const p = String(info.plaintiff || "").trim();
    const d = String(info.defendant || "").trim();
    return p || d ? `${p || "Plaintiff"} v. ${d || "Defendant"}` : "SuperSuit chronology";
  }

  /**
   * The scene document and a summary: { document, summary: { events, manual, photo, borrowed } }.
   * Throws an Error with a message for the user when there are no events or no event has a place.
   */
  function buildStory(caseData, { now = new Date() } = {}) {
    const listed = (Array.isArray(caseData?.timeline) ? caseData.timeline : []).filter(e => e && (String(e.event || "").trim() || String(e.date || "").trim()));
    // The story runs in date order, whatever order the chronology was entered in. An event without a date
    // (or one that isn't a full date) stays right after the event before it.
    const dateInput = isNode ? require("./date-input") : self.DateInput;
    let carry = "";
    const events = listed.map((e, i) => { const d = dateInput ? dateInput.iso(e.date) : ""; if (d) carry = d; return { e, i, key: carry }; })
      .sort((a, b) => (a.key !== b.key ? (a.key < b.key ? -1 : 1) : a.i - b.i)).map(x => x.e);   // undated before the first date stay first
    if (!events.length) throw new Error("The chronology is empty. Add events before exporting a story.");
    const places = events.map(e => eventLocation(e, caseData));
    if (!places.some(Boolean)) {
      throw new Error("No event has a place yet. Give an event a Location (coordinates or a Google Maps link), or cite a photo exhibit that has GPS in its metadata.");
    }
    // Events without a place borrow the nearest earlier one, or the first later one
    let last = places.find(Boolean);
    const filled = places.map(p => (p ? (last = p) : last));

    const shots = events.map((e, i) => ({
      id: `event-${i + 1}`,
      title: shotTitle(e),
      durationSec: SHOT_SECONDS,
      holdSec: HOLD_SECONDS,
      camera: { lat: filled[i].lat, lon: filled[i].lon, ...CAMERA },
    }));
    const stamp = now.toISOString();
    const document = {
      version: SCENE_DOCUMENT_VERSION,
      createdAt: stamp,
      updatedAt: stamp,
      scenes: [{ id: "opencase-chronology", title: caseTitle(caseData), stories: true, shots }],
    };
    const summary = {
      events: events.length,
      manual: places.filter(p => p?.source === "manual").length,
      photo: places.filter(p => p?.source === "photo").length,
      borrowed: places.filter(p => !p).length,
    };
    return { document, summary };
  }

  return { SCENE_DOCUMENT_VERSION, parseLocation, exhibitGps, eventLocation, shotTitle, caseTitle, buildStory };
});
