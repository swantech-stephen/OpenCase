// Shared logic: Read aloud (issue #577). Splits text into the sentences the reader speaks one at a time, so the
// person can pause, go back a sentence and see which one is being read. Legal text is full of periods that don't
// end a sentence ("Mr.", "No. 4", "O.C.G.A. § 9-11-36", "Smith v. Jones", "p. 12", "a.m."), so those don't split.
// A very long sentence (a pleading paragraph with no full stop) is cut at a semicolon, colon or comma near the
// middle, so no piece runs on for minutes. No DOM code: the player is open-read-aloud.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReadAloud = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RATES = [0.75, 1, 1.25, 1.5];
  const MAX_PIECE = 260;
  // Words before a period that don't end a sentence
  const ABBR = new Set("mr mrs ms dr jr sr st no nos v vs p pp para paras inc co corp ltd llc ex exh art sec ch fig ed cf al etc id ibid cir ct app supp dist n.d s.d m.d e.d w.d jan feb mar apr jun jul aug sep sept oct nov dec ave blvd rd hon atty esq dept govt approx est e.g i.e a.m p.m u.s u.s.c o.c.g.a f.r.c.p f.supp f.2d f.3d f.4th s.e s.e.2d s.ct l.ed".split(" "));

  const str = v => (v == null ? "" : String(v));

  /** Is the period at the end of `word` an abbreviation's, not a sentence's? */
  function isAbbreviation(word, next) {
    const w = word.toLowerCase().replace(/^[("'“‘[]+/, "").replace(/\.$/, "");
    if (ABBR.has(w)) return true;
    if (/^[a-z]$/i.test(w)) return true;                 // an initial: "J. Smith", "(a). "
    if (/^([a-z]\.)+[a-z]$/i.test(w)) return true;        // U.S, O.C.G.A
    if (/^\d+$/.test(w) && next && /^[a-z]/.test(next)) return true; // "1. the first point" (a list number)
    return false;
  }

  /** Cut one long sentence near its middle at a semicolon, colon or comma */
  function cutLong(s) {
    if (s.length <= MAX_PIECE) return [s];
    const mid = Math.floor(s.length / 2);
    let best = -1;
    for (const mark of [";", ":", ","]) {
      let i = -1, at = -1, dist = Infinity;
      while ((i = s.indexOf(mark + " ", i + 1)) !== -1) {
        const d = Math.abs(i - mid);
        if (d < dist && i > 20 && i < s.length - 20) { dist = d; at = i; }
      }
      if (at !== -1) { best = at + 1; break; }
    }
    if (best === -1) {
      best = s.lastIndexOf(" ", mid);
      if (best <= 0) return [s];
    }
    return [...cutLong(s.slice(0, best).trim()), ...cutLong(s.slice(best).trim())];
  }

  /** The text as sentences to read, in order */
  function sentences(text) {
    const t = str(text).replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
    if (!t) return [];
    const out = [];
    // Paragraph breaks always end a sentence (headings, list items)
    t.split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s)/).forEach(block => {
      const words = block.replace(/\s*\n\s*/g, " ").trim().split(" ").filter(Boolean);
      let cur = [];
      words.forEach((w, i) => {
        cur.push(w);
        const next = words[i + 1];
        const ends = /[.!?]["'”’)\]]*$/.test(w);
        if (!ends || !next) return;
        if (/\.["'”’)\]]*$/.test(w) && isAbbreviation(w.replace(/["'”’)\]]+$/, ""), next)) return;
        // A list number opening the line ("1. Plaintiff rents…") belongs to its item
        if (cur.length === 1 && /^\(?\d{1,3}[.)]$/.test(w)) return;
        // A new sentence starts with a capital, a number, a quote or a bracket
        if (!/^["'“‘(\[]?[A-Z0-9§¶]/.test(next)) return;
        out.push(cur.join(" ")); cur = [];
      });
      if (cur.length) out.push(cur.join(" "));
    });
    return out.flatMap(cutLong).filter(s => /[\p{L}\p{N}]/u.test(s));
  }

  /** The next speed in the list, wrapping round */
  function nextRate(rate) {
    const i = RATES.indexOf(Number(rate));
    return RATES[(i + 1) % RATES.length];
  }

  return { RATES, MAX_PIECE, sentences, nextRate, isAbbreviation };
});
