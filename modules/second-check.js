// Shared logic: a second reading (issue #453). Small models misread documents, so a suggestion that would change
// the case can be read again, with a fresh prompt, by a second model (AI settings → Second reading; blank uses the
// same model). This compares the two readings: when they say the same thing the suggestion shows "Confirmed by 2
// models"; when they don't, both are shown with their pages and the person picks one. No DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SecondCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));

  /** { on, model } from the AI settings (kept with the LM Studio settings, whichever provider is chosen) */
  function settings(aiSettings) {
    const c = (aiSettings && aiSettings.config && aiSettings.config.lmstudio) || {};
    return { on: c.secondCheck === "on", model: str(c.checkModel).trim() };
  }

  const words = t => str(t).toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^a-z0-9$%.' ]+/g, " ").split(/\s+/).map(w => w.replace(/^[.']+|[.']+$/g, "")).filter(Boolean);

  /** How much of the shorter text's wording is in the longer one, 0..1 */
  function overlap(a, b) {
    const wa = words(a), wb = words(b);
    if (!wa.length || !wb.length) return 0;
    const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
    const bag = new Map();
    long.forEach(w => bag.set(w, (bag.get(w) || 0) + 1));
    let hit = 0;
    short.forEach(w => { const n = bag.get(w) || 0; if (n) { hit++; bag.set(w, n - 1); } });
    const lenRatio = short.length / long.length;
    // A short quote fully inside a long one is still a different reading when the long one says much more
    return (hit / short.length) * Math.min(1, 0.4 + lenRatio);
  }

  const pageNo = p => { const m = str(p).match(/pg\.?\s*(\d+)/i); return m ? m[1] : ""; };
  const docOf = p => str(p).replace(/,?\s*pg\.?\s*\d+.*$/i, "").trim().toLowerCase();

  /**
   * Compares the first reading with the second. Each is { found, response, status, page }. Returns
   * { agree, why } — they agree when both found nothing, or both found the same status and substantially the
   * same words (the page may differ only when the words match exactly, a response repeated in two places).
   */
  function compare(first, second) {
    const a = first || {}, b = second || {};
    if (!a.found && !b.found) return { agree: true, why: "Neither reading found a response." };
    if (!b.found) return { agree: false, why: "The second reading found no response." };
    if (!a.found) return { agree: false, why: "The second reading found a response the first didn't." };
    if (str(a.status) !== str(b.status)) return { agree: false, why: `The readings differ: ${a.status || "?"} or ${b.status || "?"}.` };
    const o = overlap(a.response, b.response);
    const samePage = docOf(a.page) === docOf(b.page) && pageNo(a.page) === pageNo(b.page);
    const same = words(a.response).join(" ") === words(b.response).join(" ");
    if (o >= 0.85 && (samePage || same)) return { agree: true, why: "Both readings found the same response." };
    if (o >= 0.85) return { agree: false, why: `Same words, but on different pages (${a.page} and ${b.page}).` };
    return { agree: false, why: "The readings quote different words." };
  }

  /** What to keep on the suggestion about the check: { agreed, model, why, other? } */
  function record(first, second, { model = "" } = {}) {
    const c = compare(first, second);
    const out = { agreed: c.agree, why: c.why, model: str(model) };
    if (!c.agree) out.other = second && second.found
      ? { found: true, response: str(second.response), status: str(second.status), page: str(second.page), reason: str(second.reason) }
      : { found: false, reason: str(second && second.reason) };
    return out;
  }

  /** The suggestion after the person picks the second reading: it becomes the suggestion, the first becomes `other` */
  function useOther(suggestion) {
    const s = suggestion || {};
    const check = s.check || {};
    if (!check.other || !check.other.found) return s;
    const { check: _c, ...first } = s;
    return { ...check.other, check: { ...check, picked: true, other: { found: true, response: str(first.response), status: str(first.status), page: str(first.page), reason: str(first.reason) } } };
  }

  /**
   * Reading the answer twice: puts `check` on each timeline and count entry of the first reading, comparing it with
   * the second reading's entry for the same request. Entries are { number, status?, response?, quote, page }.
   */
  function checkAnswer(first, second, { model = "" } = {}) {
    const asReading = (e, kind) => e ? { found: true, status: kind === "timeline" ? str(e.status) : "", response: str(e.quote || e.response), page: e.page ? `Answer, Pg ${e.page}` : "Answer" }
      : { found: false, reason: "The second reading found no response to this." };
    ["timeline", "counts"].forEach(kind => {
      ((first && first[kind]) || []).forEach(entry => {
        const other = ((second && second[kind]) || []).find(e => e.number === entry.number);
        entry.check = record(asReading(entry, kind), asReading(other, kind), { model });
      });
    });
    return first;
  }

  /**
   * Check against filings read twice: puts `check` on each fix of the first reading (not on questions), comparing
   * it with the second reading's fix to the same field. Fixes are { field, proposed, status?, page }.
   */
  function checkFindings(first, second, { model = "" } = {}) {
    const asReading = f => f ? { found: true, status: str(f.status), response: str(f.proposed), page: str(f.page) }
      : { found: false, reason: "The second reading found nothing to change here." };
    (first || []).forEach(f => {
      if (f.question) return;
      const other = (second || []).find(g => !g.question && g.field === f.field);
      f.check = record(asReading(f), asReading(other), { model });
    });
    return first;
  }

  /** A filing-check fix after the person picks the second reading: its words, page and status become the fix */
  function useOtherFinding(f) {
    const c = f && f.check;
    if (!c || !c.other || !c.other.found || c.picked) return f;
    return { ...f, proposed: c.other.response, page: c.other.page, ...(c.other.status ? { status: c.other.status } : {}),
      check: { ...c, picked: true, other: { found: true, response: str(f.proposed), status: str(f.status), page: str(f.page) } } };
  }

  /** Whether a fix still waits for the person to pick between two readings (so "Accept all" leaves it) */
  const unsettled = f => Boolean(f && f.check && !f.check.agreed && !f.check.failed && !f.check.picked);

  /**
   * A discovery document read twice: puts `check` on each request of the first reading, comparing its wording and
   * response with the second reading's request of the same kind and number. Items are { kind, number, text, response, page }.
   */
  function checkItems(first, second, { model = "" } = {}) {
    const asReading = it => ({ found: true, status: "", response: `${str(it.text)} ${str(it.response)}`, page: it.page ? `Pg ${it.page}` : "" });
    (first || []).forEach(it => {
      const other = (second || []).find(o => o.kind === it.kind && String(o.number) === String(it.number));
      const c = record(asReading(it), other ? asReading(other) : { found: false, reason: "The second reading didn't find this request." }, { model });
      if (!c.agreed && other) c.other = { found: true, text: str(other.text), response: str(other.response), page: other.page ? `Pg ${other.page}` : "" };
      it.check = c;
    });
    return first;
  }

  return { settings, overlap, compare, record, useOther, checkAnswer, checkFindings, useOtherFinding, unsettled, checkItems };
});
