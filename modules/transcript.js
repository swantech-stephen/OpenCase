// Transcripts of recordings (issue #213): what a local Whisper service returns, turned into timestamped lines
// with speakers you can rename, citations to the second ("Exhibit 7, 04:31"), chronology facts, and an export
// with a certificate saying how the transcript was made.
//
// A transcript is kept on the recording's exhibit page as page.transcript:
//   { segments: [{ start, end, text, speaker }], speakers: { SPEAKER_00: "Landlord" }, language, model, engine,
//     createdAt, edited }
// and page.rawText holds its text (Transcript.toText), so search, the binder and the agent read it.
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.Transcript.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Transcript = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : null);
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

  /** 271 -> "04:31", 3725 -> "1:02:05" */
  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(num(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${String(m).padStart(2, "0")}:${s}`;
  }

  /** "04:31" -> 271, "1:02:05" -> 3725, "0:42.5" -> 42.5; null when it isn't a time */
  function parseTime(text) {
    const m = String(text ?? "").trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/);
    if (!m) return null;
    const s = Number(m[3]);
    if (s >= 60 || (m[1] && Number(m[2]) >= 60)) return null;
    return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + s;
  }

  /** "Exhibit 7, 04:31" -> { base: "Exhibit 7", time: 271 }; null when the tag doesn't end with a time */
  function splitTimeTag(tag) {
    const m = String(tag ?? "").trim().match(/^(.*?)[,\s]+(?:at\s+)?((?:\d{1,3}:)?\d{1,2}:\d{2}(?:\.\d+)?)$/i);
    if (!m || !m[1].trim()) return null;
    const time = parseTime(m[2]);
    return time == null ? null : { base: m[1].trim(), time };
  }

  /**
   * A transcript from what a Whisper service returned. Takes the JSON of openai-whisper-asr-webservice and
   * faster-whisper ({ segments: [{ start, end, text, speaker }] }), whisper.cpp's verbose_json (the same) and
   * whisper.cpp's -oj output ({ transcription: [{ offsets: { from, to } (ms), text }] }).
   */
  function fromWhisper(json, { model = "", engine = "", now = new Date() } = {}) {
    const data = json && typeof json === "object" ? json : {};
    let raw = [];
    if (Array.isArray(data.segments)) {
      raw = data.segments.map(s => ({ start: num(s.start), end: num(s.end), text: s.text, speaker: s.speaker }));
    } else if (Array.isArray(data.transcription)) {
      raw = data.transcription.map(s => ({
        start: s.offsets ? num(s.offsets.from) / 1000 : null,
        end: s.offsets ? num(s.offsets.to) / 1000 : null,
        text: s.text, speaker: s.speaker
      }));
    }
    let segments = raw
      .map(s => ({ start: s.start ?? 0, end: s.end ?? s.start ?? 0, text: clean(s.text), speaker: s.speaker ? String(s.speaker) : "" }))
      .filter(s => s.text);
    if (!segments.length && clean(data.text)) segments = [{ start: 0, end: 0, text: clean(data.text), speaker: "" }];
    return {
      segments,
      speakers: {},
      language: String(data.language || ""),
      model: String(model || ""),
      engine: String(engine || ""),
      createdAt: now.toISOString(),
      edited: false
    };
  }

  /** The speaker ids in order of first appearance */
  function speakerIds(t) {
    const out = [];
    for (const s of (t && t.segments) || []) if (s.speaker && !out.includes(s.speaker)) out.push(s.speaker);
    return out;
  }

  /** "Landlord" if renamed, otherwise "Speaker 1", "Speaker 2"… in order of first appearance */
  function speakerName(t, id) {
    if (!id) return "";
    const named = t && t.speakers && clean(t.speakers[id]);
    if (named) return named;
    const n = speakerIds(t).indexOf(id);
    return `Speaker ${n >= 0 ? n + 1 : 1}`;
  }

  /** Renames a speaker; an empty name goes back to "Speaker N" */
  function renameSpeaker(t, id, name) {
    if (!t.speakers || typeof t.speakers !== "object") t.speakers = {};
    const n = clean(name);
    if (n) t.speakers[id] = n;
    else delete t.speakers[id];
    return t;
  }

  /** One line: "[04:31] Landlord: We never got the rent." */
  function lineText(t, seg) {
    const who = speakerName(t, seg.speaker);
    return `[${formatTime(seg.start)}] ${who ? `${who}: ` : ""}${seg.text}`;
  }

  /** The whole transcript as text, one line per segment (kept in page.rawText) */
  function toText(t) {
    return ((t && t.segments) || []).map(s => lineText(t, s)).join("\n");
  }

  /** The segment playing at a moment, or -1 */
  function segmentAt(t, seconds) {
    const segs = (t && t.segments) || [];
    let found = -1;
    segs.forEach((s, i) => { if (s.start <= seconds + 0.01) found = i; });
    return found;
  }

  /** Indexes of the segments that hold every word of the query (and match a speaker's name) */
  function search(t, query) {
    const words = clean(query).toLowerCase().split(" ").filter(Boolean);
    if (!words.length) return [];
    return ((t && t.segments) || []).map((s, i) => [i, lineText(t, s).toLowerCase()])
      .filter(([, text]) => words.every(w => text.includes(w))).map(([i]) => i);
  }

  /** The citation for a moment of a recording: "Exhibit 7, 04:31" (goes inside #[…]) */
  function cite(exhibitId, seconds) {
    return `${exhibitId}, ${formatTime(seconds)}`;
  }

  /** A chronology fact quoting one line, cited to the second */
  function chronologyFact(t, seg, exhibitId, { date = "" } = {}) {
    const who = speakerName(t, seg.speaker);
    return { date, event: `${who ? `${who}: ` : ""}“${seg.text}” #[${cite(exhibitId, seg.start)}]`, status: "Pending", response: "" };
  }

  /** The certificate saying how the transcript was made, for filing with the recording */
  function certificate(t, { exhibitId = "", fileName = "", sha256 = "", duration = null } = {}) {
    const made = t && t.createdAt ? t.createdAt.slice(0, 10) : "";
    const tool = [t && t.engine ? t.engine : "Whisper", t && t.model ? `model "${t.model}"` : ""].filter(Boolean).join(", ");
    const lines = [
      "CERTIFICATE OF TRANSCRIPTION",
      "",
      `This is a transcript of ${exhibitId || "the recording"}${fileName ? ` (file "${fileName}"` : ""}${fileName && duration ? `, ${formatTime(duration)} long` : ""}${fileName ? ")" : ""}.`,
      sha256 ? `The recording transcribed has the SHA-256 hash ${sha256}.` : "",
      `It was made${made ? ` on ${made}` : ""} by automatic speech recognition (${tool}) running on the party's own server; the recording was not sent to any outside service.`,
      "Each line gives the time into the recording at which it begins." + (!speakerIds(t).length ? " Speakers were not identified."
        : " Speakers were told apart by automatic speaker separation" + (t.speakers && speakerIds(t).some(id => clean(t.speakers[id])) ? " and then named by the party." : ".")),
      t && t.edited ? "The machine transcript was reviewed and corrected by the party; the recording itself is the evidence and controls over this transcript." : "The transcript has not been corrected by hand; the recording itself is the evidence and controls over this transcript.",
      "",
      "Signed: ______________________________    Date: ______________",
      ""
    ];
    return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
  }

  /** The transcript as a text file: title, the lines, then the certificate */
  function exportText(t, info = {}) {
    const head = `TRANSCRIPT OF ${String(info.exhibitId || "RECORDING").toUpperCase()}${info.description ? `: ${info.description}` : ""}`;
    return [head, "", toText(t), "", "", certificate(t, info)].join("\n");
  }

  return { formatTime, parseTime, splitTimeTag, fromWhisper, speakerIds, speakerName, renameSpeaker, lineText, toText, segmentAt, search, cite, chronologyFact, certificate, exportText };
});
