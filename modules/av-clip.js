// Audio/video clipper (issue #277): the pure part. Which transcript lines fall inside a clip (shifted so the clip
// starts at 0:00), captions as SRT and WebVTT, the caption showing at a moment, the clip's file name, and the
// certificate that goes with it (source file, checksums, start and end). The recording itself is made in the
// browser (clip-recording.js).
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.AvClip.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AvClip = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const num = v => (typeof v === "number" && Number.isFinite(v) ? v : Number(v));

  /** 65.4 -> "1:05"; 3725 -> "1:02:05" */
  function clock(seconds) {
    const t = Math.max(0, Math.floor(num(seconds) || 0));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  /** "1:05", "01:02:05", "65", "65.5" -> seconds; null when it isn't a time */
  function parseClock(text) {
    const s = String(text == null ? "" : text).trim();
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
    const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/);
    if (!m) return null;
    return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
  }

  /** { start, end } checked against the recording's length, or { error } */
  function range(start, end, duration) {
    const a = num(start), b = num(end), d = num(duration);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { error: "Give a start and an end time, like 1:05." };
    if (a < 0) return { error: "The start can't be before 0:00." };
    if (b <= a) return { error: "The end has to come after the start." };
    if (Number.isFinite(d) && d > 0 && a >= d) return { error: `The recording is only ${clock(d)} long.` };
    const e = Number.isFinite(d) && d > 0 ? Math.min(b, d) : b;
    if (e - a > 600) return { error: "A clip can be at most 10 minutes." };
    return { start: a, end: e };
  }

  /** Transcript lines that overlap [start, end), with times relative to the clip and clipped to it */
  function captions(transcript, start, end) {
    const segs = transcript && Array.isArray(transcript.segments) ? transcript.segments : [];
    const names = (transcript && transcript.speakers) || {};
    const ids = [];
    segs.forEach(s => { if (s.speaker && !ids.includes(s.speaker)) ids.push(s.speaker); });
    const who = id => (id ? names[id] || `Speaker ${ids.indexOf(id) + 1}` : "");
    return segs
      .map(s => ({ from: num(s.start), to: Math.max(num(s.end) || 0, num(s.start)), text: String(s.text || "").trim(), speaker: who(s.speaker) }))
      .filter(s => s.text && s.to >= start && s.from < end)
      .map(s => {
        const from = Math.max(0, s.from - start);
        // A line with no end time shows for 4 seconds (or until the clip ends)
        const to = Math.min(end - start, s.to > s.from ? s.to - start : from + 4);
        return { from: Math.round(from * 1000) / 1000, to: Math.round(Math.max(from + 0.5, to) * 1000) / 1000, text: s.speaker ? `${s.speaker}: ${s.text}` : s.text };
      });
  }

  /** The caption to show at a moment into the clip, or "" */
  function captionAt(caps, t) {
    let hit = "";
    (caps || []).forEach(c => { if (t >= c.from && t < c.to) hit = c.text; });
    return hit;
  }

  const stamp = (s, sep) => {
    const ms = Math.round(Math.max(0, s) * 1000);
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000), r = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}${sep}${String(r).padStart(3, "0")}`;
  };

  function toSrt(caps) {
    return (caps || []).map((c, i) => `${i + 1}\n${stamp(c.from, ",")} --> ${stamp(c.to, ",")}\n${c.text}\n`).join("\n");
  }

  function toVtt(caps) {
    return `WEBVTT\n\n${(caps || []).map(c => `${stamp(c.from, ".")} --> ${stamp(c.to, ".")}\n${c.text}\n`).join("\n")}`;
  }

  /** "Exhibit 7 clip 1m05s-1m35s.webm" */
  function fileName(exhibitId, start, end, ext = "webm") {
    const part = s => clock(s).replace(/:/g, "m").replace(/m(\d\d)$/, "m$1s");
    return `${String(exhibitId || "Recording").replace(/[\\/:*?"<>|]/g, "")} clip ${part(start)}-${part(end)}.${ext}`;
  }

  /** What a clip exhibit records about where it came from */
  function source({ exhibitId, fileName: name = "", sha256 = "", start, end, captioned = false, createdAt = new Date().toISOString() }) {
    return { exhibitId: String(exhibitId || ""), fileName: String(name || ""), sha256: String(sha256 || ""), start: num(start), end: num(end), captioned: !!captioned, createdAt };
  }

  /** The certificate that goes with a clip */
  function certificate(src, { clipName = "", clipSha256 = "", clipExhibitId = "" } = {}) {
    const lines = [
      "CERTIFICATE OF EXCERPT",
      "",
      `${clipExhibitId ? `${clipExhibitId} ` : "This clip "}${clipName ? `(file "${clipName}") ` : ""}is an excerpt of ${src.exhibitId || "a recording"}${src.fileName ? ` (file "${src.fileName}")` : ""}, from ${clock(src.start)} to ${clock(src.end)} (${clock(src.end - src.start)} long).`,
      src.sha256 ? `The source recording has the SHA-256 hash ${src.sha256}.` : "",
      clipSha256 ? `The clip has the SHA-256 hash ${clipSha256}.` : "",
      `It was made on ${String(src.createdAt || "").slice(0, 10)} by playing the source recording from the start time to the end time and recording it unchanged${src.captioned ? ", with captions drawn over it from the transcript of the source recording (the captions are an aid and are not evidence)" : ""}. Nothing was added, removed or reordered within the clip.`,
      "The full source recording is kept unchanged and is available for comparison; it controls over this excerpt.",
      "",
      "Signed: ______________________________    Date: ______________",
      ""
    ];
    return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
  }

  return { clock, parseClock, range, captions, captionAt, toSrt, toVtt, fileName, source, certificate };
});
