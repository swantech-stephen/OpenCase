// Audio and video exhibits (issue #3): which files count as recordings, and the text of the slip sheet that
// stands in for a recording wherever a page image is expected (exhibit thumbnails, the binder, AI analysis).
//
// A recording is stored as one exhibit page:
//   { sourceFile, imageBase64: <slip sheet JPEG>, rawText: <transcript or notes, typed by the user>,
//     original: { id, ... } (the untouched file on the server), media: { kind, type, name, size, duration, width, height } }
// The page viewer plays the original; the binder prints the slip sheet and the transcript, which is how courts
// usually take a recording: lodged separately, with a placeholder page in the exhibit binder.
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.MediaExhibit.
// The DOM part (reading the file, drawing the slip sheet) is in process-media-file.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MediaExhibit = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "weba", "amr", "aif", "aiff", "wma"];
  const VIDEO_EXTENSIONS = ["mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi", "3gp", "wmv", "mpg", "mpeg"];

  const extOf = (name) => (typeof name === "string" && name.includes(".") ? name.split(".").pop().toLowerCase() : "");

  /** "audio", "video" or null, from the MIME type first and then the extension */
  function kindOf(name, type) {
    const mime = typeof type === "string" ? type.toLowerCase() : "";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    const ext = extOf(name);
    if (VIDEO_EXTENSIONS.includes(ext)) return "video";
    if (AUDIO_EXTENSIONS.includes(ext)) return "audio";
    return null;
  }

  /** 75.4 -> "1:15", 3725 -> "1:02:05"; "" for anything that isn't a usable length */
  function formatDuration(seconds) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "";
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  function formatSize(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  /** "Video recording · 2:14 · 1920 × 1080 · 48.2 MB" */
  function summary(media) {
    const m = media && typeof media === "object" ? media : {};
    const parts = [m.kind === "video" ? "Video recording" : "Audio recording"];
    const length = formatDuration(m.duration);
    if (length) parts.push(length);
    if (m.kind === "video" && m.width > 0 && m.height > 0) parts.push(`${m.width} × ${m.height}`);
    const size = formatSize(m.size);
    if (size) parts.push(size);
    return parts.join(" · ");
  }

  /**
   * The lines printed on the slip sheet, top to bottom. "sha256" is the hash of the stored original when known.
   * Each line is { text, role } where role is "title" | "file" | "detail" | "note".
   */
  function slipSheetLines(media, sha256) {
    const m = media && typeof media === "object" ? media : {};
    const lines = [
      { text: m.kind === "video" ? "VIDEO EXHIBIT" : "AUDIO EXHIBIT", role: "title" },
      { text: String(m.name || "Recording"), role: "file" },
      { text: summary(m), role: "detail" }
    ];
    if (typeof sha256 === "string" && /^[0-9a-f]{64}$/i.test(sha256)) {
      lines.push({ text: `SHA-256 ${sha256.toLowerCase()}`, role: "detail" });
    }
    lines.push({ text: "This page stands in for a recording. The original file is kept with the case and is lodged separately.", role: "note" });
    return lines;
  }

  /** Text the AI and the case context see for a recording page, alongside its transcript */
  function contextText(page) {
    const p = page && typeof page === "object" ? page : {};
    const transcript = typeof p.rawText === "string" ? p.rawText.trim() : "";
    const head = `[${summary(p.media)}: ${p.media?.name || p.sourceFile || "recording"}]`;
    return transcript ? `${head}\nTranscript / notes:\n${transcript}` : `${head}\nNo transcript has been entered yet.`;
  }

  return { AUDIO_EXTENSIONS, VIDEO_EXTENSIONS, kindOf, formatDuration, formatSize, summary, slipSheetLines, contextText };
});
