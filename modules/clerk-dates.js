// Dates and deadlines in a clerk document: the rules that need no AI.
//
// Page text goes in; proposed calendar events come out (hearings, trials, conferences, filing and service
// dates, explicit deadlines and deadlines counted from a stated date such as "within 21 days of service").
// Dates are plain "YYYY-MM-DD" strings and every calculation is done in UTC, so the result doesn't depend on
// the machine's time zone. Nothing here writes to the case: see clerk-dates-ai.js for the review pipeline.
//
// Counting rules are assumptions, not legal advice. Days are calendar days unless the text says business or
// court days. A date that falls on a weekend or a US federal holiday moves to the next court day (the
// previous one when counting back from an event). State and local court holidays are not known here.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.ClerkDates).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ClerkDates = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TYPES = ["Hearing", "Trial", "Conference", "Deadline", "Filing Date", "Service Date"];
  const DOC_TYPES = ["Notice of Hearing", "Scheduling Order", "Order", "Motion", "Complaint", "Answer", "Summons", "Notice", "Certificate of Service", "Other"];
  const MIN_YEAR = 1990;
  const MAX_YEAR = 2100;
  const MAX_QUOTE_CHARS = 300;
  const DAY_MS = 86400000;

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTH_RE = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

  const str = (value) => String(value ?? "").trim();
  const pad = (n) => String(n).padStart(2, "0");

  function clip(text, max) {
    const clean = str(text).replace(/\s+/g, " ");
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
  }

  const upperFirst = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

  // --- Calendar arithmetic -----------------------------------------------------------------------

  function validYMD(y, m, d) {
    if (!(y >= MIN_YEAR && y <= MAX_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const toMs = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const fromMs = (ms) => { const dt = new Date(ms); return isoOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()); };

  /** True for a real "YYYY-MM-DD" date in a sensible year. */
  function isIsoDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(value));
    return !!m && validYMD(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  const addDays = (iso, n) => fromMs(toMs(iso) + n * DAY_MS);
  const weekday = (iso) => new Date(toMs(iso)).getUTCDay();
  const isWeekend = (iso) => { const w = weekday(iso); return w === 0 || w === 6; };

  /** Adds calendar months, keeping the day of the month or the last day of a shorter month. */
  function addMonths(iso, n) {
    const [y, m, d] = iso.split("-").map(Number);
    const index = (y * 12 + (m - 1)) + n;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return isoOf(year, month, Math.min(d, last));
  }

  /** "Sep 14, 2026"; "" for a blank date or one that isn't YYYY-MM-DD (a caller's "or TODO" then applies, instead of
   *  a script error while a document is being drafted) */
  function formatDate(iso) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    if (!y || !MONTH_NAMES[m - 1] || !d) return "";
    return `${MONTH_NAMES[m - 1].slice(0, 3)} ${d}, ${y}`;
  }

  /** "Sat Oct 3, 2026" */
  const formatDateWithDay = (iso) => `${DAY_NAMES[weekday(iso)]} ${formatDate(iso)}`;

  /** "14:30" -> "2:30 PM" */
  function formatTime(hhmm) {
    const m = /^(\d{2}):(\d{2})$/.exec(str(hhmm));
    if (!m) return "";
    const h = Number(m[1]);
    return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
  }

  // --- Holidays ----------------------------------------------------------------------------------

  function nthWeekday(year, month, dow, n) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return isoOf(year, month, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
  }

  function lastWeekday(year, month, dow) {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lastDow = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
    return isoOf(year, month, lastDay - ((lastDow - dow + 7) % 7));
  }

  /** The day a fixed-date holiday is observed: Saturday moves to Friday, Sunday to Monday. */
  function observed(iso) {
    const w = weekday(iso);
    if (w === 6) return addDays(iso, -1);
    if (w === 0) return addDays(iso, 1);
    return iso;
  }

  const holidayCache = new Map();

  /** Map of observed US federal holiday dates to their names for one year. */
  function holidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);
    const days = new Map();
    const fixed = (month, day, name) => days.set(observed(isoOf(year, month, day)), name);
    fixed(1, 1, "New Year's Day");
    days.set(nthWeekday(year, 1, 1, 3), "Martin Luther King Jr. Day");
    days.set(nthWeekday(year, 2, 1, 3), "Presidents Day");
    days.set(lastWeekday(year, 5, 1), "Memorial Day");
    if (year >= 2021) fixed(6, 19, "Juneteenth");
    fixed(7, 4, "Independence Day");
    days.set(nthWeekday(year, 9, 1, 1), "Labor Day");
    days.set(nthWeekday(year, 10, 1, 2), "Columbus Day");
    fixed(11, 11, "Veterans Day");
    days.set(nthWeekday(year, 11, 4, 4), "Thanksgiving");
    fixed(12, 25, "Christmas Day");
    holidayCache.set(year, days);
    return days;
  }

  /** The holiday's name when `iso` is an observed US federal holiday, otherwise "". */
  function holidayName(iso) {
    const year = Number(iso.slice(0, 4));
    const own = holidays(year).get(iso);
    if (own) return own;
    // New Year's Day on a Saturday is observed on December 31 of the year before
    if (iso.endsWith("-12-31") && holidays(year + 1).get(iso)) return "New Year's Day";
    return "";
  }

  const isCourtDay = (iso) => !isWeekend(iso) && !holidayName(iso);

  /**
   * Moves a date off a weekend or holiday: forward by default, backward when counting back from an event.
   * Returns { date, rolled, from, reason } where reason names the weekend day or the holiday.
   */
  function rollToCourtDay(iso, direction = 1) {
    let date = iso;
    let reason = "";
    while (!isCourtDay(date)) {
      if (!reason) reason = holidayName(date) || (weekday(date) === 6 ? "a Saturday" : "a Sunday");
      date = addDays(date, direction);
    }
    return { date, rolled: date !== iso, from: iso, reason };
  }

  /** Counts business days (skipping weekends and holidays) from a date; negative counts backward. */
  function addCourtDays(iso, n) {
    let date = iso;
    let left = Math.abs(n);
    const step = n < 0 ? -1 : 1;
    while (left > 0) {
      date = addDays(date, step);
      if (isCourtDay(date)) left -= 1;
    }
    return date;
  }

  /**
   * A deadline counted from a date. `amount` of `unit` (day|week|month) after the start, or before it with
   * direction -1. `business` counts court days. The result is moved off weekends and holidays.
   */
  function computeDeadline({ start, amount, unit = "day", business = false, direction = 1 }) {
    if (!isIsoDate(start) || !Number.isFinite(amount)) return null;
    let raw;
    if (business) raw = addCourtDays(start, amount * direction);
    else if (unit === "month") raw = addMonths(start, amount * direction);
    else raw = addDays(start, amount * (unit === "week" ? 7 : 1) * direction);
    const rolled = rollToCourtDay(raw, direction);
    return { date: rolled.date, counted: raw, rolled: rolled.rolled, reason: rolled.reason };
  }

  // --- Finding dates and times in text -----------------------------------------------------------

  /** Every date written in the text: [{ start, end, text, iso }], in order. */
  function findDates(text) {
    const source = String(text ?? "");
    const found = [];
    const add = (m, y, mo, d) => {
      if (!validYMD(y, mo, d)) return;
      const start = m.index;
      const end = start + m[0].length;
      if (found.some(f => start < f.end && end > f.start)) return;
      found.push({ start, end, text: m[0], iso: isoOf(y, mo, d) });
    };
    const monthNumber = (name) => MONTHS[name.slice(0, 3).toLowerCase()];

    for (const m of source.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m, +m[1], +m[2], +m[3]);
    for (const m of source.matchAll(new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) add(m, +m[3], monthNumber(m[1]), +m[2]);
    for (const m of source.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+)?${MONTH_RE}\\.?,?\\s+(\\d{4})\\b`, "gi"))) add(m, +m[3], monthNumber(m[2]), +m[1]);
    for (const m of source.matchAll(/(?<![\d/.-])(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-])/g)) {
      const year = m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4]);
      add(m, year, +m[1], +m[3]);
    }
    for (const m of source.matchAll(/(?<![\d/.-])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\d/.-])/g)) add(m, +m[3], +m[1], +m[2]);

    return found.sort((a, b) => a.start - b.start);
  }

  const TIME_RE = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\b\.?|\bnoon\b/gi;

  /** Every time of day written in the text: [{ start, end, hhmm }]. */
  function findTimes(text) {
    const out = [];
    for (const m of String(text ?? "").matchAll(TIME_RE)) {
      let hhmm;
      if (m[0].toLowerCase() === "noon") {
        hhmm = "12:00";
      } else {
        const hour = Number(m[1]);
        const minute = m[2] === undefined ? 0 : Number(m[2]);
        if (hour < 1 || hour > 12 || minute > 59) continue;
        const pm = m[3].toLowerCase() === "p";
        hhmm = `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`;
      }
      out.push({ start: m.index, end: m.index + m[0].length, hhmm });
    }
    return out;
  }

  // --- Sentences ---------------------------------------------------------------------------------

  const ABBREVIATIONS = new Set([
    "a.m", "p.m", "mr", "mrs", "ms", "dr", "no", "nos", "esq", "inc", "co", "corp", "llc", "llp", "ltd", "jr", "sr", "v", "vs",
    "st", "ste", "rm", "dept", "div", "ct", "ga", "hon", "et", "al", "u.s", "fed", "civ", "ave", "blvd", "rd", "sec",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec"
  ]);

  function isSentenceBreak(text, i) {
    const c = text[i];
    if (c === "\n") return text[i - 1] === "\n";
    if (c !== "." && c !== "!" && c !== "?") return false;
    if (i + 1 < text.length && !/\s/.test(text[i + 1])) return false;
    const rest = text.slice(i + 1).trimStart();
    if (!rest) return true;
    if (c === ".") {
      // "9:30 a.m. Defendant shall..." starts a new sentence, but "10 a.m. Eastern" or "2 p.m. Monday" does not
      if (/^[ap]\.m$/i.test(text.slice(Math.max(0, i - 3), i))) {
        return /^[A-Z]/.test(rest) && !/^(?:Eastern|Central|Pacific|Mountain|E[SD]T|C[SD]T|P[SD]T|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.test(rest);
      }
      const token = (/(?<![A-Za-z0-9])([A-Za-z]+(?:\.[A-Za-z]+)*)$/.exec(text.slice(Math.max(0, i - 8), i)) || [""])[0].toLowerCase();
      if (token && (token.length === 1 || ABBREVIATIONS.has(token))) return false;
    }
    return !/[a-z]/.test(rest[0]);
  }

  /** Start and end of the sentence around a position (bounded, since PDF text often has no line breaks). */
  function sentenceBounds(text, index, reach = 450) {
    let start = Math.max(0, index - reach);
    for (let i = index - 1; i >= Math.max(0, index - reach); i--) {
      if (isSentenceBreak(text, i)) { start = i + 1; break; }
    }
    let end = Math.min(text.length, index + reach);
    for (let i = index; i < Math.min(text.length, index + reach); i++) {
      if (isSentenceBreak(text, i)) { end = i + 1; break; }
    }
    return { start, end };
  }

  // --- Words that say what a date is -------------------------------------------------------------

  const EVENT_RE = /\b((?:(?:jury|bench|non-?jury|pre-?trial|status|case management|scheduling|settlement|discovery|telephone|telephonic|final pretrial|motion|evidentiary|show cause|contempt|summary judgment|sentencing|bond|preliminary injunction|temporary restraining order|final|initial|dispute resolution)\s+)?(?:conference|hearing|trial|mediation|arbitration|arraignment|oral argument|calendar call))\b/gi;
  const RECITAL_RE = /\b(was held|were held|having (?:heard|considered|reviewed)|came (?:on )?(?:for|before)|following (?:a|the) (?:hearing|trial)|after (?:a|the) (?:hearing|trial)|(?<!be )(?:heard|held|tried|argued) on)\b/i;
  const TO_BE_HEARD_RE = /\b(?:will|shall|is to|are to|to) be heard\b/i;
  const DEADLINE_MARKER_RE = /\b(on or before|no later than|not later than|due(?: on| by| date)?|deadline(?: is| of| for)?|expires?(?: on)?|until|prior to|by)[\s:,-]*(?:the\s+)?(?:end of\s+)?(?:\w+day,?\s+)?$/i;
  const DEADLINE_VERB_RE = /\b(file|filed|serve|served|respond|response|answer|produce|complete|submit|exchange|disclose|designate|provide|pay|appear|close|reply|object|supplement|amend)\b/i;
  const MODAL_RE = /\b(shall|must|required|should|may|will|ordered|directed)\b/i;
  const FILED_BEFORE_RE = /\b(filed|file[- ]stamped|e-?filed|recorded)\b[^.;]{0,25}$/i;
  const SERVED_BEFORE_RE = /\b(served|mailed|delivered|e-?served|emailed)\b[^.;]{0,35}$/i;
  const SIGNED_BEFORE_RE = /\b(entered|signed|issued|decided)\b[^.;]{0,25}$/i;

  /** The scheduled-event label nearest the date, e.g. { label: "Motion hearing", type: "Hearing" }. */
  function eventKind(sentence, datePos) {
    let best = null;
    for (const m of sentence.matchAll(EVENT_RE)) {
      const distance = Math.abs(m.index - datePos);
      if (!best || distance < best.distance) best = { word: m[1], distance };
    }
    if (!best) return TO_BE_HEARD_RE.test(sentence) ? { label: "Hearing", type: "Hearing" } : null;
    const lower = best.word.toLowerCase();
    let type = "Hearing";
    if (/\btrial$/.test(lower)) type = "Trial";
    else if (/(conference|mediation|arbitration|calendar call)$/.test(lower)) type = "Conference";
    const label = lower.replace(/^non-?jury/, "non-jury").replace(/^pre-?trial/, "pretrial");
    return { label: upperFirst(label), type };
  }

  /** Where the hearing is: courtroom, courthouse or an address the text gives near the date. */
  function findLocation(text) {
    const parts = [];
    const room = /\b((?:[Cc]ourt\s?[Rr]oom|CTRM\.?|Ctrm\.?|Room|Rm\.?|Division|Dept\.?|Department)\s+[A-Z0-9]{1,5}(?:-[A-Z0-9]+)?)\b/.exec(text);
    if (room) parts.push(room[1].replace(/\s+/g, " "));
    const house = /(?:\b(?:at|in)\s+the\s+|[,(]\s*|^)((?:[A-Z][\w.&'-]*\s+){0,5}(?:Courthouse|Court House|Justice Center|Judicial Center|Courts? Building|Government Center|Judicial Complex|Annex))\b/.exec(text);
    if (house) parts.push(house[1].replace(/\s+/g, " "));
    const address = /\blocated at\s+([^.;]{5,90}?)(?=\.\s|;|$)/.exec(text);
    if (address && !house) parts.push(address[1].trim());
    return parts.join(", ");
  }

  const MOTION_RE = /\b(motions?\s+(?:to|for|in)\s+[A-Za-z' -]{3,60}?)(?=\s+(?:will|shall|is|are|was|has|set|scheduled|filed|be|on|at|and)\b|[,.;]|$)/i;

  /** Short description of what must be done, from the words around a deadline: "Defendant: file an answer". */
  function deadlineTitle(before) {
    const isDue = /(?:^|\b(?:that|ordered|and)\s+)([^,;.]{3,60}?)\s+(?:is|are|shall be|will be)\s+due\s*$/i.exec(before.slice(-260));
    if (isDue) return clip(`${upperFirst(isDue[1].replace(/\s+/g, " ").trim())} due`, 90);
    const tail = before.slice(-260).replace(/[\s,;:-]*(?:on or before|no later than|not later than|due(?: on| by)?|by|prior to|until)[\s:,-]*(?:the\s+)?(?:end of\s+)?(?:\w+day,?\s+)?$/i, "");
    const modal = /\b(shall|must|is required to|are required to|is directed to|are directed to|is ordered to|are ordered to|will|may)\s+(be\s+)?([^,;.]{3,90})$/i.exec(tail);
    if (modal) {
      const subjectText = tail.slice(0, modal.index).split(/\b(?:that|ordered|and)\s+/i).pop().replace(/[^\w'\- ]+/g, " ").trim();
      const subject = subjectText.split(/\s+/).slice(-5).join(" ").replace(/^(?:the|all|any)\s+/i, "");
      const action = modal[3].replace(/\s+/g, " ").trim();
      const hasSubject = subject && subject.length <= 40 && !/^(?:it|is|hereby)$/i.test(subject);
      // "Responses shall be filed" -> "Responses due"
      if (hasSubject && modal[2] && /^\w+$/.test(action)) return clip(`${upperFirst(subject)} due`, 90);
      if (hasSubject) return clip(`${upperFirst(subject)}: ${action}`, 90);
      return clip(upperFirst(action), 90);
    }
    const noun = /\b(response|answer|reply|brief|objection|motion|report|disclosure|discovery|appeal|payment)s?\b[^.;]{0,30}$/i.exec(tail);
    return noun ? `${upperFirst(noun[1].toLowerCase())} due` : "Deadline";
  }

  /** Window of the sentence to show as the source quote. */
  function quoteFor(text, bounds, pos) {
    let sentence = text.slice(bounds.start, bounds.end).trim();
    // PDF text has no line breaks, so a heading can run into the sentence: start at the last ALL-CAPS phrase ("PLEASE TAKE NOTICE that ...")
    const offset = text.indexOf(sentence, bounds.start);
    let capsStart = -1;
    for (const m of sentence.matchAll(/\b(?:[A-Z]{2,}[.,]?\s+){2,}(?=[A-Za-z])/g)) {
      if (m.index > 0 && offset + m.index < pos) capsStart = m.index;
    }
    if (capsStart > 0) sentence = sentence.slice(capsStart);
    if (sentence.length <= MAX_QUOTE_CHARS) return clip(sentence, MAX_QUOTE_CHARS);
    const from = Math.max(bounds.start, pos - 150);
    const to = Math.min(bounds.end, pos + 150);
    return clip(text.slice(from, to), MAX_QUOTE_CHARS);
  }

  // --- Dates written in a page: what each one is -------------------------------------------------

  /**
   * Looks at the words around one date and says what it is, or null when it is just a date mentioned in the
   * text (a contract date, a birthday). `anchor` marks dates that other deadlines can be counted from.
   */
  function classifyDate(text, date) {
    const bounds = sentenceBounds(text, date.start);
    const sentence = text.slice(bounds.start, bounds.end);
    const lower = sentence.toLowerCase();
    const pos = date.start - bounds.start;
    const before = sentence.slice(Math.max(0, pos - 90), pos);
    const base = { date: date.iso, quote: quoteFor(text, bounds, date.start), bounds, source: "rules", computed: false };
    const ordered = /\bordered\b/i.test(sentence);

    // 1. A deadline stated as a date: "on or before October 6, 2026"
    const marker = DEADLINE_MARKER_RE.exec(before);
    if (marker) {
      const plainBy = /^by$/i.test(marker[1]);
      const strong = !plainBy && !/^(until|prior to)$/i.test(marker[1]);
      const eventBefore = /\b(?:hearing|trial|conference|mediation)\b/i.test(before.slice(-40));
      if (!eventBefore && (strong || (DEADLINE_VERB_RE.test(sentence) && MODAL_RE.test(sentence)))) {
        return { ...base, type: "Deadline", title: deadlineTitle(sentence.slice(0, pos)), ordered, notes: ordered ? "Set by court order." : "" };
      }
    }

    // 2. A filing, service or signing date: "Filed in Office this 15th day of September, 2026"
    // A filing date inside a sentence about a hearing belongs to some other paper (the motion), not this document
    const related = !!eventKind(sentence, pos);
    if (FILED_BEFORE_RE.test(before)) {
      return related ? { ...base, type: "Filing Date", title: "Related filing" } : { ...base, type: "Filing Date", title: "Document filed", anchor: "filing" };
    }
    if (SERVED_BEFORE_RE.test(before)) {
      return related ? { ...base, type: "Service Date", title: "Related service" } : { ...base, type: "Service Date", title: "Document served", anchor: "service" };
    }
    if (SIGNED_BEFORE_RE.test(before) && /(order|judgment|ruling|notice|summons)/i.test(sentence)) {
      return /\border\b/i.test(sentence)
        ? { ...base, type: "Filing Date", title: "Order entered", anchor: "order" }
        : { ...base, type: "Filing Date", title: "Document signed", anchor: "signed" };
    }

    // 3. A court date
    const kind = eventKind(sentence, pos);
    if (kind && !RECITAL_RE.test(sentence)) {
      const motion = kind.type === "Hearing" && !/motion/i.test(kind.label) ? MOTION_RE.exec(sentence) : null;
      const title = motion ? `${kind.label} on ${upperFirst(motion[1].replace(/\s+/g, " "))}` : kind.label;
      const afterDate = sentence.slice(pos);
      const nearby = text.slice(bounds.start, Math.min(text.length, bounds.end + 320));
      return { ...base, type: kind.type, title, afterDate, location: findLocation(nearby) };
    }

    // 4. Certificates of service and signature lines
    if (/\b(certify|certificate of service|served|service)\b/.test(lower) && /\b(this|day of|on)\b/.test(lower)) {
      return { ...base, type: "Service Date", title: "Document served", anchor: "service" };
    }
    if (/\b(respectfully submitted|so ordered|dated)\b/.test(lower)) {
      return /\bso ordered\b/.test(lower)
        ? { ...base, type: "Filing Date", title: "Order signed", anchor: "order" }
        : { ...base, type: "Filing Date", title: "Document signed", anchor: "signed" };
    }
    return null;
  }

  /** The time of day nearest the date, inside the same sentence. */
  function timeNear(text, date, bounds) {
    const slice = text.slice(bounds.start, bounds.end);
    const pos = date.start - bounds.start;
    let best = null;
    findTimes(slice).forEach(t => {
      const distance = t.start >= pos ? t.start - date.end + bounds.start : pos - t.end;
      if (distance > 80) return;
      if (!best || distance < best.distance) best = { hhmm: t.hhmm, distance };
    });
    return best ? best.hhmm : "";
  }

  // --- Deadlines counted from another date ("within 21 days of service") ------------------------

  const NUMBER_WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
  };

  /** "21", "thirty", "twenty-one" -> number, or null. */
  function wordsToNumber(value) {
    const text = str(value).toLowerCase();
    if (/^\d{1,3}$/.test(text)) return Number(text);
    if (text in NUMBER_WORDS) return NUMBER_WORDS[text];
    const compound = /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\s](one|two|three|four|five|six|seven|eight|nine)$/.exec(text);
    return compound ? NUMBER_WORDS[compound[1]] + NUMBER_WORDS[compound[2]] : null;
  }

  const NUM = "(\\d{1,3}|[A-Za-z]+(?:[-\\s][A-Za-z]+)?)";
  const COUNT_UNIT = "(?:\\((\\d{1,3})\\)\\s*)?(calendar|business|court|working|judicial)?\\s*(days?|weeks?|months?)";
  const WITHIN_RE = new RegExp(`\\bwithin\\s+${NUM}\\s*${COUNT_UNIT}\\b([^.;]{0,100})`, "gi");
  const BEFORE_RE = new RegExp(`\\b${NUM}\\s*${COUNT_UNIT}\\s+(?:before|prior to)\\s+(?:the\\s+)?(trial|hearing|conference|mediation|calendar call|pretrial conference)\\b`, "gi");

  /** Which kind of date a phrase counts from: service, order, filing, hearing or trial; "" when it doesn't say. */
  function anchorKindOf(tail) {
    const t = tail.toLowerCase();
    if (/\b(service|served|receipt|receiving|received|notice of)\b/.test(t)) return "service";
    if (/\b(entry|this order|the order|date of this|signing|signed)\b/.test(t)) return "order";
    if (/\b(filing|filed|this motion|the motion)\b/.test(t)) return "filing";
    if (/\bhearing\b/.test(t)) return "hearing";
    if (/\btrial\b/.test(t)) return "trial";
    return "";
  }

  const ANCHOR_LABELS = { service: "service", order: "the order date", filing: "filing", signed: "the date the document was signed", hearing: "the hearing", trial: "the trial" };
  const ANCHOR_CHAINS = {
    service: ["service"],
    order: ["order", "filing", "signed"],
    filing: ["filing", "signed", "order"],
    hearing: ["hearing"],
    trial: ["trial"],
    signed: ["signed", "filing", "order"]
  };

  function pickAnchor(anchors, kind, docType) {
    let chain = ANCHOR_CHAINS[kind];
    if (!chain) chain = /order/i.test(docType) ? ["order", "filing", "signed", "service"] : ["service", "filing", "signed", "order"];
    for (const key of chain) if (anchors[key]) return { kind: key, date: anchors[key].date, assumed: !kind };
    return null;
  }

  /**
   * "within 21 days of service", "no later than 14 days before the hearing": counted from the date the
   * document gives for the start. Returns { events, unresolved } where unresolved phrases had no start date.
   */
  function findRelativeDeadlines(text, anchors, docType, page) {
    const events = [];
    const unresolved = [];
    const seen = new Set();
    const handle = (m, amount, unit, kindWord, back) => {
      const bounds = sentenceBounds(text, m.index);
      const key = `${m.index}`;
      if (seen.has(key)) return;
      seen.add(key);
      const business = /^(business|court|working|judicial)$/i.test(kindWord || "") && !/^calendar$/i.test(kindWord || "");
      let anchor = null;
      if (back) {
        const target = /trial/i.test(m[5]) ? "trial" : "hearing";
        const kind = anchors[target] ? target : (anchors.hearing ? "hearing" : (anchors.trial ? "trial" : ""));
        if (kind) anchor = { kind, date: anchors[kind].date, assumed: false };
      } else {
        anchor = pickAnchor(anchors, anchorKindOf(m[5] || ""), docType);
      }
      const quote = clip(text.slice(bounds.start, bounds.end), MAX_QUOTE_CHARS);
      const phrase = clip(m[0], 80);
      if (!anchor) {
        unresolved.push({ page, quote, phrase });
        return;
      }
      const result = computeDeadline({ start: anchor.date, amount, unit, business, direction: back ? -1 : 1 });
      if (!result) return;
      const span = `${amount} ${business ? "court " : ""}${unit}${amount === 1 ? "" : "s"}`;
      const notes = [
        `Counted ${span} ${back ? "before" : "after"} ${ANCHOR_LABELS[anchor.kind]} (${formatDate(anchor.date)}) = ${formatDate(result.counted)}.`,
        anchor.assumed ? `The document doesn't say what to count from; ${ANCHOR_LABELS[anchor.kind]} was assumed.` : "",
        result.rolled ? `${formatDateWithDay(result.counted)} is ${result.reason}, so it moved to ${formatDateWithDay(result.date)}.` : "",
        "Assumes calendar days unless the text says otherwise. Check the governing rule. This is not legal advice."
      ].filter(Boolean).join(" ");
      const ordered = /\bordered\b/i.test(text.slice(bounds.start, bounds.end));
      events.push({
        title: deadlineTitle(text.slice(bounds.start, m.index)),
        date: result.date, type: "Deadline", quote, source: "rules", computed: true, ordered,
        notes: ordered ? `Set by court order. ${notes}` : notes,
        bounds, anchorKind: anchor.kind
      });
    };

    for (const m of text.matchAll(WITHIN_RE)) {
      const amount = Number(m[2]) || wordsToNumber(m[1]);
      if (!amount) continue;
      handle(m, amount, m[4].toLowerCase().replace(/s$/, ""), m[3], false);
    }
    for (const m of text.matchAll(BEFORE_RE)) {
      const amount = Number(m[2]) || wordsToNumber(m[1]);
      if (!amount) continue;
      handle(m, amount, m[4].toLowerCase().replace(/s$/, ""), m[3], true);
    }
    return { events, unresolved };
  }

  // --- Document type -----------------------------------------------------------------------------

  /** Best guess at what the document is, from the words at the top of the first page. */
  function guessDocType(pages) {
    const head = str((pages && pages[0] && pages[0].text) || "").slice(0, 900).toUpperCase();
    const all = (pages || []).map(p => str(p.text)).join(" ").slice(0, 4000).toUpperCase();
    if (/NOTICE OF (?:HEARING|TRIAL|MOTION)|NOTICE OF (?:STATUS|PRETRIAL|MEDIATION)/.test(head)) return "Notice of Hearing";
    if (/SCHEDULING ORDER|CASE MANAGEMENT ORDER|PRETRIAL ORDER|TRIAL ORDER/.test(head)) return "Scheduling Order";
    if (/CERTIFICATE OF SERVICE/.test(head)) return "Certificate of Service";
    if (/\bSUMMONS\b/.test(head)) return "Summons";
    if (/\bORDER\b/.test(head) && !/\bMOTION\b/.test(head.replace(/ORDER ON .*MOTION/, ""))) return "Order";
    if (/\b(?:COMPLAINT|PETITION)\b/.test(head)) return "Complaint";
    if (/\bANSWER\b/.test(head)) return "Answer";
    if (/\bMOTION\b/.test(head)) return "Motion";
    if (/\bORDER\b/.test(head)) return "Order";
    if (/\bNOTICE\b/.test(head)) return "Notice";
    if (/SO ORDERED/.test(all)) return "Order";
    return "Other";
  }

  // --- Putting it together -----------------------------------------------------------------------

  function score(event) {
    return (event.time ? 1 : 0) + (event.location ? 1 : 0) + (event.computed ? 0.2 : 0) + Math.min(str(event.title).length, 80) / 200;
  }

  /** Merges events on the same date and type (a hearing named in the heading and again in the body). */
  function mergeSameDay(events) {
    const byKey = new Map();
    const order = [];
    events.forEach(event => {
      const key = `${event.date}|${event.type}|${event.type === "Deadline" ? normalizeTitle(event.title) : ""}`;
      const have = byKey.get(key);
      if (!have) {
        byKey.set(key, event);
        order.push(key);
        return;
      }
      const keep = score(event) > score(have) ? event : have;
      const other = keep === event ? have : event;
      if (!keep.time && other.time) keep.time = other.time;
      if (!keep.location && other.location) keep.location = other.location;
      byKey.set(key, keep);
    });
    return order.map(key => byKey.get(key));
  }

  /**
   * Reads the pages ([{ page, text }]) and returns { docType, events, unresolved }. Events are
   * { title, date, time, type, location, notes, quote, page, source, computed }, oldest first.
   * `opts.anchors` can supply start dates the pages don't contain, e.g. { service: { date: "2026-09-14" } }.
   */
  function extractFromPages(pages, opts = {}) {
    // Typographic quotes become plain ones (same length), so "Plaintiff’s" reads the same as "Plaintiff's"
    const list = (pages || []).map(p => ({ page: p.page, text: String(p.text ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"') })).filter(p => p.text.trim());
    const docType = guessDocType(list);
    const events = [];
    const anchors = { ...(opts.anchors || {}) };

    list.forEach(({ page, text }) => {
      findDates(text).forEach(date => {
        const found = classifyDate(text, date);
        if (!found) return;
        const { bounds, afterDate, anchor, ...event } = found;
        event.page = page;
        event.time = (event.type === "Hearing" || event.type === "Trial" || event.type === "Conference") ? timeNear(text, date, bounds) : "";
        event.location = event.location || "";
        event.notes = event.notes || "";
        events.push(event);
        if (anchor && !anchors[anchor]) anchors[anchor] = { date: event.date, page };
        if (event.type === "Hearing" && !anchors.hearing) anchors.hearing = { date: event.date, page };
        if (event.type === "Trial" && !anchors.trial) anchors.trial = { date: event.date, page };
      });
    });

    const unresolved = [];
    list.forEach(({ page, text }) => {
      const relative = findRelativeDeadlines(text, anchors, docType, page);
      relative.events.forEach(({ bounds, anchorKind, ...event }) => events.push({ ...event, page, time: "", location: "" }));
      unresolved.push(...relative.unresolved);
    });

    // Deadlines in an order are court-ordered even when the word "ordered" isn't in their own sentence
    if (/order/i.test(docType)) {
      events.forEach(event => {
        if (event.type !== "Deadline" || event.ordered) return;
        event.ordered = true;
        event.notes = event.notes ? `Set by court order. ${event.notes}` : "Set by court order.";
      });
    }

    const merged = mergeSameDay(events);
    merged.sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || ""));
    return { docType, events: merged, unresolved };
  }

  // --- Comparing with what is already on the calendar --------------------------------------------

  const STOP_WORDS = new Set(["the", "a", "an", "of", "to", "for", "and", "on", "in", "at", "by", "re", "with"]);

  function normalizeTitle(title) {
    return str(title).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }

  function titleTokens(title) {
    return new Set(normalizeTitle(title).split(" ").filter(w => w && !STOP_WORDS.has(w)).map(w => w.replace(/(?<!s)s$/, "")));
  }

  /** 0 to 1: how much of the shorter title is found in the other. */
  function titleSimilarity(a, b) {
    const x = titleTokens(a);
    const y = titleTokens(b);
    if (!x.size || !y.size) return normalizeTitle(a) === normalizeTitle(b) ? 1 : 0;
    let shared = 0;
    x.forEach(token => { if (y.has(token)) shared += 1; });
    return shared / Math.min(x.size, y.size);
  }

  /** The same date with a similar title (or the same type with the same date and no better title to compare). */
  function isDuplicateEvent(a, b) {
    if (!a || !b) return false;
    if (str(a.date).split("T")[0] !== str(b.date).split("T")[0]) return false;
    return titleSimilarity(a.title, b.title) >= 0.5;
  }

  /** Sets `duplicateOf` (the matching existing event's title) on each proposal that is already on the calendar. */
  function markDuplicates(proposals, existing) {
    return proposals.map(proposal => {
      const match = (existing || []).find(event => isDuplicateEvent(proposal, event));
      return { ...proposal, duplicateOf: match ? str(match.title) || "Untitled event" : "" };
    });
  }

  return {
    TYPES, DOC_TYPES, MIN_YEAR, MAX_YEAR,
    isIsoDate, addDays, addMonths, weekday, isWeekend, formatDate, formatDateWithDay, formatTime,
    holidays, holidayName, isCourtDay, rollToCourtDay, addCourtDays, computeDeadline,
    findDates, findTimes, sentenceBounds, wordsToNumber, findLocation,
    guessDocType, extractFromPages, mergeSameDay,
    normalizeTitle, titleSimilarity, isDuplicateEvent, markDuplicates, clip
  };
});
