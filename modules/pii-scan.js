// Personal-info scan: finds what court privacy rules say to redact before a paper is filed or produced (for
// example Fed. R. Civ. P. 5.2 and the state rules like it): Social Security and taxpayer numbers, birth dates,
// financial account and card numbers, and names the person adds (a minor child's name). It only suggests; the
// person ticks what to black out, and the boxes become ordinary redactions on the page.
//
// Pure logic, shared with Node (tests): scanText finds hits in text, scanCase walks the case's documents, and
// boxesFor turns a hit into rectangles on the page from the OCR words (tesseract.js) of its image.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PiiScan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const digits = s => str(s).replace(/\D+/g, "");

  const KINDS = {
    ssn: { label: "Social Security number", keep: "Last four digits only" },
    tin: { label: "Taxpayer ID number", keep: "Last four digits only" },
    dob: { label: "Birth date", keep: "Year only" },
    card: { label: "Card number", keep: "Last four digits only" },
    account: { label: "Account number", keep: "Last four digits only" },
    term: { label: "Name or word you listed", keep: "Initials only, for a minor" }
  };

  // Luhn check, so a long number is only called a card number when it is one
  function luhn(num) {
    let sum = 0, alt = false;
    for (let i = num.length - 1; i >= 0; i--) {
      let d = Number(num[i]);
      if (alt) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
      alt = !alt;
    }
    return num.length >= 13 && sum % 10 === 0;
  }

  const near = (text, at, re, span = 40) => re.test(text.slice(Math.max(0, at - span), at));

  /**
   * The personal identifiers in a text: [{ kind, label, text, index, keep }]. `terms` are extra names or words to
   * find (each at least 2 letters), matched as whole words without case.
   */
  function scanText(text, { terms = [] } = {}) {
    const t = str(text);
    const hits = [];
    const taken = [];
    const add = (kind, index, match) => {
      const end = index + match.length;
      if (taken.some(([a, b]) => index < b && end > a)) return;
      taken.push([index, end]);
      hits.push({ kind, label: KINDS[kind].label, text: match, index, keep: KINDS[kind].keep });
    };
    let m;
    // SSN: 123-45-6789 / 123 45 6789, or nine digits after "SSN" / "social security"
    const ssn = /\b(?!000|666|9\d\d)\d{3}([- ])(?!00)\d{2}\1(?!0000)\d{4}\b/g;
    while ((m = ssn.exec(t))) add("ssn", m.index, m[0]);
    const ssnCue = /\b\d{9}\b/g;
    while ((m = ssnCue.exec(t))) if (near(t, m.index, /\b(ssn|s\.s\.n|social security|soc\.? sec)\b[^\n]{0,20}$/i)) add("ssn", m.index, m[0]);
    // Employer / taxpayer ID: 12-3456789
    const tin = /\b\d{2}-\d{7}\b/g;
    while ((m = tin.exec(t))) add("tin", m.index, m[0]);
    // Card numbers: 13-19 digits in groups, passing the Luhn check
    const card = /\b\d(?:[ -]?\d){12,18}\b/g;
    while ((m = card.exec(t))) if (luhn(digits(m[0]))) add("card", m.index, m[0]);
    // Account and routing numbers: 6-17 digits after "account", "acct", "routing", "IBAN", "policy"…
    const acct = /\b[0-9][0-9 -]{4,20}[0-9]\b/g;
    while ((m = acct.exec(t))) {
      const n = digits(m[0]);
      if (n.length >= 6 && n.length <= 17 && near(t, m.index, /\b(account|acct|a\/c|routing|aba|iban|policy|member|loan|card)\b[^\n]{0,24}$/i)) add("account", m.index, m[0]);
    }
    // Birth dates: a date right after "DOB", "date of birth", "born"
    const date = /\b(?:\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]* \d{4})\b/gi;
    while ((m = date.exec(t))) if (near(t, m.index, /\b(dob|d\.o\.b|date of birth|birth ?date|born( on)?|birthday)\b[^\n]{0,12}$/i, 30)) add("dob", m.index, m[0]);
    // Names and words the person listed
    (terms || []).map(x => str(x).trim()).filter(x => x.replace(/[^\p{L}]/gu, "").length >= 2).forEach(term => {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "giu");
      while ((m = re.exec(t))) add("term", m.index, m[0]);
    });
    return hits.sort((a, b) => a.index - b.index);
  }

  // A page's text: what the PDF held, else what OCR read
  const pageText = p => str(p && (p.text || p.rawText));

  /**
   * Every hit in the case's documents: [{ doc, docLabel, page (0-based), hasImage, hits }], one entry per page
   * with hits. `documents` is [{ doc, label }] (CaseDocs order).
   */
  function scanDocuments(documents, opts = {}) {
    const out = [];
    (documents || []).forEach(({ doc, label }) => {
      (doc && Array.isArray(doc.pages) ? doc.pages : []).forEach((p, i) => {
        const hits = scanText(pageText(p), opts);
        if (hits.length) out.push({ doc, docLabel: str(label), page: i, hasImage: Boolean(p && p.imageBase64), hits, redacted: redactionCount(p) });
      });
    });
    return out;
  }

  const redactionCount = p => (Array.isArray(p && p.annotations) ? p.annotations.filter(a => a && a.type === "redact").length : 0);

  const squash = s => str(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

  /**
   * Rectangles (0–1 of the page image) covering a hit, from OCR words [{ text, bbox: { x0, y0, x1, y1 } }] on an
   * image `width` × `height`. Finds the shortest run of words whose letters and digits contain the hit's; a hit
   * split over two lines gives one rectangle per line. Returns [] when the words don't contain it.
   */
  function boxesFor(hit, words, width, height, { pad = 2, occurrence = 0 } = {}) {
    const want = squash(hit && hit.text);
    if (!want || !Array.isArray(words) || !words.length || !(width > 0) || !(height > 0)) return [];
    const list = words.filter(w => w && w.bbox && squash(w.text));
    const has = (i, len) => squash(list.slice(i, i + len).map(w => w.text).join("")).includes(want);
    // Each place the hit is on the page, in reading order: the shortest run from each word that holds it, where
    // that first word is needed (so one place isn't counted again from the word before it)
    const places = [];
    for (let i = 0; i < list.length; i++) {
      for (let len = 1; len <= Math.min(8, list.length - i); len++) {
        if (!has(i, len)) continue;
        if (!(len > 1 && has(i + 1, len - 1)) && !places.some(([a, l]) => i < a + l && i + len > a)) places.push([i, len]);
        break;
      }
    }
    const place = places[occurrence];
    if (!place) return [];
    const run = list.slice(place[0], place[0] + place[1]);
    // One rectangle per line of the run
    const lines = [];
    run.forEach(w => {
      const b = w.bbox;
      const line = lines.find(l => Math.abs(l.y0 - b.y0) < (b.y1 - b.y0) * 0.6);
      if (line) { line.x0 = Math.min(line.x0, b.x0); line.x1 = Math.max(line.x1, b.x1); line.y0 = Math.min(line.y0, b.y0); line.y1 = Math.max(line.y1, b.y1); }
      else lines.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
    });
    return lines.map(l => {
      const x = Math.max(0, l.x0 - pad), y = Math.max(0, l.y0 - pad);
      const w = Math.min(width, l.x1 + pad) - x, h = Math.min(height, l.y1 + pad) - y;
      return { x: round(x / width), y: round(y / height), w: round(w / width), h: round(h / height) };
    });
  }
  /** Boxes for each of a page's hits ([[box…] per hit]); the second hit with the same text gets its second place */
  function boxesForHits(hits, words, width, height, opts = {}) {
    const seen = new Map();
    return (hits || []).map(h => {
      const key = squash(h && h.text);
      const n = seen.get(key) || 0;
      seen.set(key, n + 1);
      return boxesFor(h, words, width, height, { ...opts, occurrence: n });
    });
  }
  const round = n => Math.round(n * 10000) / 10000;

  /** The words of a tesseract.js result, from data.words or data.blocks → paragraphs → lines → words */
  function wordsOf(data) {
    if (!data) return [];
    if (Array.isArray(data.words) && data.words.length) return data.words;
    const out = [];
    (data.blocks || []).forEach(b => (b.paragraphs || []).forEach(p => (p.lines || []).forEach(l => (l.words || []).forEach(w => out.push(w)))));
    return out;
  }

  /** Adds redaction boxes to a page, skipping any already there. Returns how many were added. */
  function addRedactions(page, boxes, newId) {
    if (!page || !Array.isArray(boxes) || !boxes.length) return 0;
    if (!Array.isArray(page.annotations)) page.annotations = [];
    let added = 0;
    boxes.forEach(b => {
      const dup = page.annotations.some(a => a && a.type === "redact" && Math.abs(a.x - b.x) < 0.005 && Math.abs(a.y - b.y) < 0.005 && Math.abs(a.w - b.w) < 0.01);
      if (dup || !(b.w > 0) || !(b.h > 0)) return;
      page.annotations.push({ id: newId ? newId() : `r${Date.now().toString(36)}${added}`, type: "redact", color: "black", x: b.x, y: b.y, w: b.w, h: b.h, pii: true });
      added++;
    });
    return added;
  }

  /** What to tell the person the rule allows to stay: "XXX-XX-6789" for an SSN, "1987" for a birth date */
  function masked(hit) {
    const t = str(hit && hit.text);
    if (!hit) return "";
    if (hit.kind === "dob") { const y = t.match(/\d{4}/); return y ? y[0] : "the year"; }
    if (hit.kind === "term") return t.split(/\s+/).map(w => `${w[0].toUpperCase()}.`).join("");
    // Each digit but the last four becomes X; dashes and spaces stay, so it reads like the original
    let keep = 4;
    return t.split("").reverse().map(ch => (/\d/.test(ch) ? (keep-- > 0 ? ch : "X") : ch)).reverse().join("").trim();
  }

  return { KINDS, scanText, scanDocuments, boxesFor, boxesForHits, wordsOf, addRedactions, masked, luhn, pageText };
});
