// Dictation and read-aloud (issue #352): the pure parts. Putting spoken text into a field where the cursor is,
// splitting a spoken story into dated chronology facts for the person to accept, and turning a reply or a page
// into plain sentences to read aloud. Shared by the browser and the tests.
//
//   Dictation.insert(value, start, end, spoken) -> { value, caret }
//   Dictation.storyMessages(story, caseData, { today }) / Dictation.STORY_SCHEMA / Dictation.facts(reply, story)
//   Dictation.speakable(markdown) -> plain text
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Dictation = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));

  /** Puts spoken text at the cursor, with a space or capital where the words around it need one */
  function insert(value, start, end, spoken) {
    const v = str(value), said = str(spoken).replace(/\s+/g, " ").trim();
    if (!said) return { value: v, caret: end };
    const a = Math.max(0, Math.min(Number.isFinite(start) ? start : v.length, v.length));
    const b = Math.max(a, Math.min(Number.isFinite(end) ? end : a, v.length));
    const before = v.slice(0, a), after = v.slice(b);
    const sentenceStart = !before.trim() || /[.!?]\s*$|\n\s*$/.test(before);
    let text = sentenceStart ? said[0].toUpperCase() + said.slice(1) : said;
    if (before && !/\s$/.test(before)) text = ` ${text}`;
    if (after && !/^[\s.,;:!?)]/.test(after)) text = `${text} `;
    return { value: before + text + after, caret: before.length + text.length };
  }

  const STORY_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["facts"],
    properties: {
      facts: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["date", "event", "quote"],
          properties: {
            date: { type: "string", description: "YYYY-MM-DD, YYYY-MM or YYYY when the story gives it; empty if it doesn't" },
            event: { type: "string", description: "One fact, in the first person as the person told it, one or two sentences" },
            quote: { type: "string", description: "The words from the story this fact comes from, copied exactly" }
          }
        }
      }
    }
  };

  function storyMessages(story, caseData = {}, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const info = caseData.caseInfo || {};
    const known = (Array.isArray(caseData.timeline) ? caseData.timeline : []).slice(-40).map(e => `- ${str(e.date)}: ${str(e.event).replace(/#\[[^\]]*\]/g, "").slice(0, 160)}`).join("\n");
    return [
      { role: "system", content: [
        "You split a person's spoken account of what happened into separate, dated facts for their case chronology.",
        "Keep their words and point of view. Don't add anything they didn't say, don't judge it, and don't give legal advice.",
        "One fact per event. Use a date only when the story gives one (relative dates like \"two days later\" count from the last date given; today is " + today + "). Leave the date empty if it isn't clear.",
        "For each fact, copy the words it comes from exactly into quote.",
        "Skip facts already in the chronology below.",
        info.plaintiff || info.defendant ? `The case: ${str(info.plaintiff) || "plaintiff"} v. ${str(info.defendant) || "defendant"}.` : ""
      ].filter(Boolean).join("\n") },
      { role: "user", content: `${known ? `Already in the chronology:\n${known}\n\n` : ""}The story:\n${str(story).slice(0, 20000)}` }
    ];
  }

  const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  /** The model's facts, kept only when their quote is really in the story, with a usable date or none */
  function facts(reply, story) {
    const list = reply && Array.isArray(reply.facts) ? reply.facts : [];
    const said = norm(story);
    return list.map(f => ({
      date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(f.date).trim()) ? str(f.date).trim() : "",
      event: str(f.event).replace(/\s+/g, " ").trim(),
      quote: str(f.quote).replace(/\s+/g, " ").trim()
    })).filter(f => f.event && (!f.quote || said.includes(norm(f.quote))));
  }

  /** Markdown and citations out, so a reply reads aloud as sentences */
  function speakable(text) {
    return str(text)
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/#\[([^\]]*)\]|§\[([^\]]*)\]/g, (m, a, b) => ` (${a || b})`)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "")
      .replace(/^\s*[-*+]\s+/gm, "")
      .replace(/[*_`>|~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  return { insert, STORY_SCHEMA, storyMessages, facts, speakable };
});
