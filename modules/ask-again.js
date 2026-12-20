// Ask again when the readers disagree (#1244). When the page-text reader and the AI model read a field differently,
// the model is asked once more about that field alone: its name, the lines of the page near both values, and "which
// of these does the page say?". The answer is kept only when that value is on the page on a line with (or next to)
// the field's name. Small models misread one number in a long prompt more often than in a short one, so the narrow
// question settles many of these. Pure logic shared with the tests; the browser side is open-ask-again.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AskAgain = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const low = s => str(s).toLowerCase();
  const STOP = new Set(["the", "and", "for", "from", "with", "date", "day", "days", "this", "that", "your", "amount"]);

  const SCHEMA = { type: "json_schema", json_schema: { name: "which_reading", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["answer"],
    properties: { answer: { type: "string", enum: ["A", "B", "neither"] } } } } };

  /** The words of a field's name worth finding on the page ("Gross pay" → ["gross", "pay"]) */
  function labelWords(label) {
    const w = low(label).split(/[^a-z0-9]+/).filter(x => x.length >= 3 && !STOP.has(x));
    return w.length ? w : low(label).split(/[^a-z0-9]+/).filter(x => x.length >= 2);
  }
  const has = (line, needles) => needles.some(n => n && low(line).includes(low(n)));
  const named = (line, words) => words.length > 0 && words.every(w => low(line).includes(w));

  /** The lines of the page with either value, and the line before and after each; at most 14 lines */
  function snippet(text, needlesA, needlesB) {
    const lines = str(text).split(/\r?\n/);
    const keep = new Set();
    lines.forEach((l, i) => { if (has(l, needlesA) || has(l, needlesB)) [i - 1, i, i + 1].forEach(j => { if (j >= 0 && j < lines.length) keep.add(j); }); });
    return [...keep].sort((a, b) => a - b).slice(0, 14).map(i => lines[i].trim()).filter(Boolean).join("\n");
  }

  /** Is this value on the page on a line with the field's name, or right next to one? */
  function grounded(text, needles, label) {
    const lines = str(text).split(/\r?\n/), words = labelWords(label);
    return lines.some((l, i) => has(l, needles) && (named(l, words) || named(lines[i - 1] || "", words)));
  }

  /**
   * The request for one disagreement. item: { id, label, shown, altShown, needles, altNeedles }. Which reading is A
   * changes from field to field (by its id), so a model that always answers A doesn't always pick the same reader.
   * Returns { messages, schema, order } or null when neither value is on the page.
   */
  function question(item, text) {
    const nA = item.needles || [], nB = item.altNeedles || [];
    const lines = snippet(text, nA, nB);
    if (!lines) return null;
    const flip = [...str(item.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 2 === 1;
    const order = flip ? ["other", "kept"] : ["kept", "other"];
    const val = w => (w === "kept" ? item.shown : item.altShown);
    return {
      order,
      schema: SCHEMA,
      messages: [
        { role: "system", content: "You check one field read from a document. Answer only from the lines given. Reply with JSON: {\"answer\": \"A\"}, {\"answer\": \"B\"} or {\"answer\": \"neither\"}." },
        { role: "user", content: `Field: ${str(item.label)}\n\nLines from the page:\n${lines}\n\nWhich of these does the page say for "${str(item.label)}"?\nA: ${val(order[0])}\nB: ${val(order[1])}\nIf the page doesn't clearly say one of them for this field, answer neither.` }
      ]
    };
  }

  /** Reads the model's reply: "kept", "other", or null (neither, unreadable, or the value isn't by the field's name) */
  function judge(item, q, reply, text) {
    if (!q) return null;
    let a = reply && typeof reply === "object" ? reply.answer : reply;
    a = str(a).trim().replace(/^["'\s]+|["'.\s]+$/g, "").toUpperCase();
    const pick = a === "A" ? q.order[0] : a === "B" ? q.order[1] : null;
    if (!pick) return null;
    const needles = pick === "kept" ? item.needles || [] : item.altNeedles || [];
    return grounded(text, needles, item.label) ? pick : null;
  }

  /** Counts for the reader bench: { asked, settled, wrong, unsettled } given [{ winner, truth }] ("kept"/"other"/null) */
  function score(runs) {
    const out = { asked: 0, settled: 0, wrong: 0, unsettled: 0 };
    for (const r of Array.isArray(runs) ? runs : []) {
      out.asked++;
      if (!r.winner) out.unsettled++;
      else if (r.truth && r.winner !== r.truth) out.wrong++;
      else out.settled++;
    }
    return out;
  }

  return { SCHEMA, labelWords, snippet, grounded, question, judge, score };
});
