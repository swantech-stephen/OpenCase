// A date as a person types it or the agent reads it from a document, as YYYY-MM-DD: 2026-03-03, 3/3/2026 (US
// order), March 3, 2026 or 3 March 2026. "" for anything else, so a field is left blank rather than guessed.
// Pure: shared with Node (tests, and the modules that store dates).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DateInput = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  function iso(v) {
    const s = (v == null ? "" : String(v)).trim();
    const out = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= DAYS[m - 1] ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "");
    const month = name => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/))) return out(m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return out(m[3], +m[1], +m[2]);
    if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i))) return out(m[3], month(m[1]), +m[2]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})$/i))) return out(m[3], month(m[2]), +m[1]);
    return "";
  }

  return { iso };
});
