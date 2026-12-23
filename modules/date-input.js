// A date as a person types it or the agent reads it from a document, as YYYY-MM-DD: 2026-03-03, 3/3/2026 (US
// order), March 3, 2026 or 3 March 2026. "" for anything else, so a field is left blank rather than guessed.
// parse() also reads a month or a year alone ("Oct 2025", "2025") and says how exact the date is.
// Pure: shared with Node (tests, and the modules that store dates).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DateInput = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const MONTHS_LONG = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

  const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const out = (y, m, d) => {
    y = +y;
    return y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= (m === 2 && !leap(y) ? 28 : DAYS[m - 1]) ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
  };
  const month = name => MONTHS.indexOf(String(name).slice(0, 3).toLowerCase()) + 1;
  const isMonth = name => month(name) > 0 && (name.length <= 4 || MONTHS_LONG.some(l => l.startsWith(name.toLowerCase().replace(/\.$/, "")) || name.toLowerCase().replace(/\.$/, "") === "sept"));

  /** The date as YYYY-MM-DD, or "" when it isn't a whole real date. Never shifted by the time zone. */
  function iso(v) {
    const s = (v == null ? "" : String(v)).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/)) || (m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/))) return out(m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return out(m[3], +m[1], +m[2]);
    if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i)) && isMonth(m[1])) return out(m[3], month(m[1]), +m[2]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})$/i)) && isMonth(m[2])) return out(m[3], month(m[2]), +m[1]);
    return "";
  }

  /**
   * A typed date and how exact it is: { iso, precision: "day" | "month" | "year" | "" }. A month ("Oct 2025",
   * "10/2025", "2025-10") gives the 1st of that month; a year ("2025") gives January 1. iso is "" when unreadable.
   */
  function parse(v) {
    const s = (v == null ? "" : String(v)).trim();
    const day = iso(s);
    if (day) return { iso: day, precision: "day" };
    let m;
    if ((m = s.match(/^(?:early|mid|late|around|about|circa|c\.)?\s*([a-z]{3,9})\.?,?\s+(\d{4})$/i)) && isMonth(m[1])) { const d = out(m[2], month(m[1]), 1); return { iso: d, precision: d ? "month" : "" }; }
    if ((m = s.match(/^(\d{1,2})[/-](\d{4})$/)) || (m = s.match(/^(\d{4})-(\d{1,2})$/))) {
      const [y, mo] = m[1].length === 4 ? [m[1], +m[2]] : [m[2], +m[1]];
      const d = out(y, mo, 1); return { iso: d, precision: d ? "month" : "" };
    }
    if ((m = s.match(/^(?:early|mid|late|around|about|circa|c\.|in)?\s*(\d{4})$/i))) { const d = out(m[1], 1, 1); return { iso: d, precision: d ? "year" : "" }; }
    return { iso: "", precision: "" };
  }

  /**
   * The calendar day a moment fell on where the person is. A timestamp kept in UTC ("2026-05-13T03:30:00.000Z") cut
   * to its first ten letters gives tomorrow's date all evening west of Greenwich. A plain date, or a time with no
   * zone, is already local and is kept as written. "" when it isn't a date.
   */
  function localDay(value) {
    const s = value == null ? "" : String(value);
    if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return "";
    if (!/T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    if (isNaN(d)) return s.slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  return { iso, parse, localDay };
});
