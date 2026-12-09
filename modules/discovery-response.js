// Our responses to discovery the other side served on us: which items to answer, how each is numbered and
// worded in the document, and when the response is due.
//
// Three kinds of response document are built from the other side's items (`servedBy` = their side, worked out
// by party-side.js):
//   interrogatories    -> Answers to Interrogatories        (caseData.interrogatories)
//   documentRequests   -> Responses to Requests for Production (caseData.documentRequests)
//   admissions         -> Responses to Requests for Admission  (their items in caseData.timeline)
// Counts are not here: the answer pleading (generate-legal-pleading.js) already responds count by count.
//
// Pure logic with no DOM code. The caption, signature and certificate of service come from the doc-* helpers
// in the browser; generate-discovery-responses.js puts them together with the pieces built here.
//
// Dual-format: require()d in tests, imported as a module in the browser (sets window.DiscoveryResponse).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoveryResponse = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const jurisdictions = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const instructions = () => (isNode ? require("./doc-instructions") : self.DocInstructions);
  const clerkDates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);

  const KINDS = {
    interrogatories: {
      listKey: "interrogatories",
      noun: "interrogatory",
      plural: "interrogatories",
      itemLabel: "Interrogatory",
      numberLabel: "INTERROGATORY NO.",
      menuLabel: "Answers to interrogatories",
      documentName: "answers to interrogatories",
      draftType: "interrogatory-answers",
      ruleKey: "interrogatories",
      statuses: ["Answered", "Objection"]
    },
    documentRequests: {
      listKey: "documentRequests",
      noun: "request for production",
      plural: "requests for production",
      itemLabel: "Request",
      numberLabel: "REQUEST NO.",
      menuLabel: "Responses to requests for production",
      documentName: "responses to requests for production",
      draftType: "rfp-responses",
      ruleKey: "rfp",
      statuses: ["Produced", "Objection"]
    },
    admissions: {
      listKey: "timeline",
      noun: "request for admission",
      plural: "requests for admission",
      itemLabel: "Request",
      numberLabel: "REQUEST NO.",
      menuLabel: "Responses to requests for admission",
      documentName: "responses to requests for admission",
      draftType: "rfa-responses",
      ruleKey: "rfa",
      statuses: ["Admitted", "Denied", "Objection"]
    }
  };
  const KIND_NAMES = Object.keys(KINDS);

  const str = (value) => String(value == null ? "" : value);

  function escapeHtml(value) {
    return str(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  /** Escaped text for a document: exhibit tags #[Exhibit 1, Pg 1] print as (Exhibit 1, Pg 1), line breaks are kept */
  function documentText(text) {
    return escapeHtml(text).split("#[").join("(").split("]").join(")").replace(/\r?\n/g, "<br>");
  }

  const isKind = (kind) => KIND_NAMES.includes(kind);

  function requireKind(kind) {
    if (!isKind(kind)) throw new Error(`Unknown kind of discovery response: ${kind}`);
    return KINDS[kind];
  }

  // --- Dates -------------------------------------------------------------------------------------

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** "2026-11-04" for a valid calendar date written that way, otherwise "" */
  function parseDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(value).trim());
    if (!match) return "";
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? str(value).trim() : "";
  }

  const toUtc = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };

  const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

  /** "Nov 4, 2026" for "2026-11-04", or "" */
  function formatDate(iso) {
    const clean = parseDate(iso);
    if (!clean) return "";
    const [y, m, d] = clean.split("-").map(Number);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
  }

  /** Today as "YYYY-MM-DD" in the computer's own time zone */
  function todayIso(now = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  /** The response days for a case: the "days to respond" setting from the case info, else 30 */
  function responseDays(info) {
    return instructions().responseDays({ info });
  }

  /**
   * When a response is due: { date, counted, rolled, reason }. `counted` is the date served plus the response days;
   * when that falls on a weekend or court holiday, `date` is the next court day (O.C.G.A. § 1-3-1(d)(3),
   * Fed. R. Civ. P. 6(a)) and `reason` names the day ("a Saturday", "Memorial Day"). Null when no valid date was served.
   */
  function dueDateInfo(servedOn, days) {
    const served = parseDate(servedOn);
    if (!served) return null;
    const counted = fromUtc(toUtc(served) + days * DAY_MS);
    const roll = clerkDates().rollToCourtDay(counted);
    return { date: roll.date, counted, rolled: roll.rolled, reason: roll.reason };
  }

  /** The date a response is due (see dueDateInfo). "" when no valid date was served. */
  function dueDate(servedOn, days) {
    const info = dueDateInfo(servedOn, days);
    return info ? info.date : "";
  }

  /** Whole days from `fromIso` to `toIso`. Negative once the date has passed. */
  function daysBetween(fromIso, toIso) {
    return Math.round((toUtc(toIso) - toUtc(fromIso)) / DAY_MS);
  }

  /**
   * Where an item stands on its deadline. `responded` items are never overdue. state is one of:
   * "unknown" (no valid date served), "done", "upcoming", "today", "overdue".
   */
  function deadline({ servedOn, days, responded = false, today = todayIso(), extendedTo = "" }) {
    const served = parseDate(servedOn);
    if (!served) return { servedOn: "", due: "", daysLeft: null, state: "unknown" };
    // An extension replaces the counted day (still moved off a weekend or court holiday)
    const extended = parseDate(extendedTo);
    const dueInfo = extended
      ? (roll => ({ date: roll.date, counted: extended, rolled: roll.rolled, reason: roll.reason }))(clerkDates().rollToCourtDay(extended))
      : dueDateInfo(served, days);
    const due = dueInfo.date;
    const daysLeft = daysBetween(today, due);
    let state = "upcoming";
    if (responded) state = "done";
    else if (daysLeft < 0) state = "overdue";
    else if (daysLeft === 0) state = "today";
    const info = { servedOn: served, due, daysLeft, state };
    if (extended) info.extended = true;
    if (dueInfo.rolled) Object.assign(info, { movedFrom: dueInfo.counted, movedReason: dueInfo.reason });
    return info;
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  /** One plain sentence about the deadline, for the item cards */
  function deadlineText(info) {
    if (info.state === "unknown") return "Date served not entered.";
    const moved = info.movedFrom ? ` (moved from ${formatDate(info.movedFrom)}, ${info.movedReason})` : "";
    const served = `Served ${formatDate(info.servedOn)}. Response due ${formatDate(info.due)}${info.extended ? " (extended)" : ""}${moved}`;
    if (info.state === "done") return `${served}.`;
    if (info.state === "overdue") return `${served}, ${plural(-info.daysLeft, "day")} ago.`;
    if (info.state === "today") return `${served}, which is today.`;
    return `${served}, in ${plural(info.daysLeft, "day")}.`;
  }

  // --- Which items, in what order ----------------------------------------------------------------

  /** Quoted request text for an item. Requests for admission are stated as "Admit that …", as the ones we serve are. */
  function requestText(kind, item) {
    if (kind !== "admissions") return str(item.text).trim();
    const event = str(item.event || item.description).trim();
    if (!event) return "";
    // A request ingested from the other side's document keeps its own wording ("Admit the genuineness of…")
    if (/^(?:please\s+)?admit\b/i.test(event)) return event;
    const date = str(item.date).trim();
    return `Admit that ${date ? `on or about ${date}, ` : ""}${event}`.replace(/^Admit that Admit that/i, "Admit that");
  }

  /** The response status of an item as the document uses it */
  function statusOf(kind, item) {
    const response = str(item.response).trim();
    if (kind === "admissions") {
      const status = str(item.status).trim();
      return KINDS.admissions.statuses.includes(status) ? status : "Pending";
    }
    const status = side().normalizeDiscoveryStatus(kind, item.status, response);
    // A response with the status left on "not yet" counts as given
    return status === "Pending" && response ? side().respondedStatus(kind) : status;
  }

  /** True when the item still needs something from us before the document is complete */
  function needsResponse(kind, status, response) {
    if (status === "Pending") return true;
    if (str(response).trim()) return false;
    if (kind === "interrogatories") return true;           // an answer or an objection with nothing written
    if (kind === "documentRequests") return status === "Objection";   // "Produced" alone is a complete response
    return status === "Objection";                         // "Admitted" and "Denied" stand on their own
  }

  /**
   * The other side's items of one kind, numbered the way they numbered them (1, 2, 3 among their items).
   * Each entry is { number, index, id, text, date, status, response, servedOn, needsResponse }, where `index` is
   * the position in the case's list, so the item can be found again. An event with no text is skipped.
   */
  // --- Request numbers ---------------------------------------------------------------------------

  /** The number an item was served with, when the app knows it (stored at ingest or typed in), else 0. */
  function storedNumber(item) {
    const n = Number(item && typeof item === "object" ? item.number : NaN);
    return Number.isInteger(n) && n > 0 && n < 100000 ? n : 0;
  }

  /**
   * The number each item in a list goes by, counted separately for each side the way each side serves them: the
   * number it was served with when stored, otherwise one more than the item before it on the same side. So a
   * request missed at ingest and added later, or one deleted, doesn't shift the numbers of the others (#112).
   */
  function servedNumbers(list, role) {
    const last = { ours: 0, theirs: 0 };
    return (Array.isArray(list) ? list : []).map(item => {
      const key = item && typeof item === "object" && side().isOurs(item, role) ? "ours" : "theirs";
      const n = storedNumber(item) || last[key] + 1;
      last[key] = n;
      return n;
    });
  }

  /**
   * Numbers that look wrong in a discovery list, per side: { ours: { duplicates, gaps }, theirs: { … } }, each a
   * sorted list of numbers. A gap is a number below the highest that no item has (often a request ingest missed).
   */
  function numberingProblems(caseData, kind) {
    const k = requireKind(kind);
    const role = caseData && caseData.partyRole;
    const list = caseData && Array.isArray(caseData[k.listKey]) ? caseData[k.listKey] : [];
    const numbers = servedNumbers(list, role);
    const result = {};
    ["ours", "theirs"].forEach(key => {
      const mine = [];
      list.forEach((item, i) => {
        if (!item || typeof item !== "object" || (side().isOurs(item, role) ? "ours" : "theirs") !== key) return;
        if (kind === "admissions" && !requestText(kind, item)) return;
        mine.push(numbers[i]);
      });
      const seen = new Set();
      const duplicates = new Set();
      mine.forEach(n => (seen.has(n) ? duplicates.add(n) : seen.add(n)));
      const highest = mine.length ? Math.max(...mine) : 0;
      const gaps = [];
      for (let n = 1; n < highest; n++) if (!seen.has(n)) gaps.push(n);
      result[key] = { duplicates: [...duplicates].sort((a, b) => a - b), gaps };
    });
    return result;
  }

  function entries(caseData, kind) {
    const k = requireKind(kind);
    const role = caseData && caseData.partyRole;
    const list = caseData && Array.isArray(caseData[k.listKey]) ? caseData[k.listKey] : [];
    const out = [];
    let last = 0;
    list.forEach((item, index) => {
      if (!item || typeof item !== "object" || !side().isTheirs(item, role)) return;
      const text = requestText(kind, item);
      if (!text) return;
      const number = storedNumber(item) || last + 1;
      last = number;
      const response = str(item.response).trim();
      const status = statusOf(kind, item);
      out.push({
        number,
        index,
        id: item.id || "",
        text,
        date: str(item.date).trim(),
        status,
        response,
        servedOn: parseDate(item.servedOn),
        needsResponse: needsResponse(kind, status, response)
      });
    });
    return out;
  }

  /** The entries that still need a response from us */
  const unanswered = (caseData, kind) => entries(caseData, kind).filter(entry => entry.needsResponse);

  // --- Words for the document --------------------------------------------------------------------

  const upper = (text) => str(text).toUpperCase();

  /** "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST SET OF INTERROGATORIES" */
  function documentTitle(ctx, kind) {
    const active = upper(ctx.activeRole);
    const opposing = upper(ctx.opposingRole);
    if (kind === "interrogatories") return `${active}'S ANSWERS TO ${opposing}'S FIRST SET OF INTERROGATORIES`;
    if (kind === "documentRequests") return `${active}'S RESPONSES TO ${opposing}'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS`;
    requireKind(kind);
    return `${active}'S RESPONSES TO ${opposing}'S FIRST SET OF REQUESTS FOR ADMISSION`;
  }

  /** Text for the caption block, next to the case number */
  function captionTitle(kind) {
    if (kind === "interrogatories") return "ANSWERS TO INTERROGATORIES";
    if (kind === "documentRequests") return "RESPONSES TO REQUEST FOR PRODUCTION OF DOCUMENTS";
    requireKind(kind);
    return "RESPONSES TO REQUESTS FOR ADMISSION";
  }

  /** ", served on Oct 12, 2026" when every item has the same date served, else "" */
  function servedPhrase(list) {
    const dates = [...new Set(list.map(entry => entry.servedOn).filter(Boolean))];
    const allDated = list.length > 0 && list.every(entry => entry.servedOn);
    return allDated && dates.length === 1 ? `, served on ${formatDate(dates[0])}` : "";
  }

  /** The "COMES NOW …" paragraph(s). `appearance` is docAppearance(ctx): who is responding, and how. */
  function preamble(ctx, kind, list, { appearance } = {}) {
    const k = requireKind(kind);
    const who = appearance || `${ctx.activeRole},`;
    const theirDocument = {
      interrogatories: `First Set of Interrogatories`,
      documentRequests: `First Request for Production of Documents`,
      admissions: `First Set of Requests for Admission`
    }[kind];
    const verb = kind === "interrogatories" ? "answers" : "responds to";
    const j = ctx.jurisdiction || jurisdictions().get();
    const lead = `COMES NOW ${who} pursuant to ${jurisdictions().citeOr(j, k.ruleKey)}, and ${verb} ${ctx.opposingRole}’s ${theirDocument}${servedPhrase(list)}, as follows:`;
    return `
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        ${escapeHtml(lead)}
      </p>
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        These ${kind === "interrogatories" ? "answers" : "responses"} are based on the information now known to ${escapeHtml(ctx.activeRole)} and will be supplemented or corrected as the applicable rules require.
      </p>`;
  }

  const BLANK_LINE = `____________________________________________________________________`;

  /** The text without a leading "Denied." or "Objection:" that the label in front of it already says */
  function withoutLead(text, word) {
    return str(text).replace(new RegExp(`^\\s*${word}\\s*(?:[.:;–—-]+\\s*|$)`, "i"), "");
  }

  /** The response part of one entry: { label, html } */
  function responseParts(kind, entry) {
    const blank = `<br>${BLANK_LINE}<br>${BLANK_LINE}<br>${BLANK_LINE}`;
    const body = (text) => (text.trim() ? documentText(text.trim()) : "");

    if (kind === "admissions") {
      if (entry.status === "Admitted") return { label: "ADMITTED.", html: body(withoutLead(entry.response, "admitted")) };
      if (entry.status === "Denied") return { label: "DENIED.", html: body(withoutLead(entry.response, "denied")) };
      if (entry.status === "Objection") return { label: "OBJECTION.", html: body(withoutLead(entry.response, "objection")) || blank };
      return { label: "RESPONSE:", html: body(entry.response) || blank };
    }
    if (entry.status === "Objection") return { label: "OBJECTION:", html: body(withoutLead(entry.response, "objection")) || blank };
    if (kind === "interrogatories") return { label: "ANSWER:", html: body(entry.response) || blank };
    if (entry.status === "Produced" && !entry.response.trim()) return { label: "RESPONSE:", html: "Responsive documents are produced with this response." };
    return { label: "RESPONSE:", html: body(entry.response) || blank };
  }

  /** The numbered requests, each restated and followed by our response. Blank lines are printed where there is none. */
  function itemsHtml(kind, list) {
    const k = requireKind(kind);
    return list.map(entry => {
      const { label, html } = responseParts(kind, entry);
      return `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0; color: #000;">
        <strong>${k.numberLabel} ${entry.number}:</strong> ${documentText(entry.text)}
      </p>
      <div data-response style="margin-left: 36pt; margin-bottom: 18pt; color: #000; line-height: 1.5;">
        <strong>${label}</strong>${html ? ` ${html}` : ""}
      </div>`;
    }).join("");
  }

  /** The centered heading above the numbered items */
  function sectionHeading(kind) {
    return `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase; page-break-after: avoid;">
        ${escapeHtml(requireKind(kind).plural)}
      </div>`;
  }

  /**
   * The oath that goes with answers to interrogatories. `header` and `caption` are the court header and
   * caption HTML, so the page can stand alone when the party signs it before a notary.
   */
  function verification(ctx, { header = "", caption = "" } = {}) {
    const name = escapeHtml(ctx.activeParty || "[Name]");
    return `
      <div data-section="verification" style="page-break-before: always; margin-top: 36pt; color: #000;">
        ${header}
        ${caption}

        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin: 18pt 0;">
          VERIFICATION
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          Personally appeared before the undersigned officer authorized to administer oaths, <strong>${name}</strong>, who, being first duly sworn, deposes and states under oath that he/she is the ${escapeHtml(ctx.activeRole)} in the above-captioned civil action, and that the facts stated in the foregoing answers to interrogatories are true and correct to the best of his/her personal knowledge, information, and belief.
        </p>

        <div style="margin-top: 36pt; float: right; width: 300px; text-align: left; line-height: 1.4;">
          ____________________________________<br>
          <strong>${name}</strong>, Affiant
        </div>
        <div style="clear: both;"></div>

        <div style="margin-top: 36pt; line-height: 1.6;">
          Sworn to and subscribed before me<br>
          this _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          NOTARY PUBLIC<br>
          My Commission Expires: _______________
        </div>
      </div>`;
  }

  return {
    KINDS, KIND_NAMES, isKind, storedNumber, servedNumbers, numberingProblems,
    documentText, parseDate, formatDate, todayIso, responseDays, dueDateInfo, dueDate, daysBetween, deadline, deadlineText,
    requestText, statusOf, needsResponse, entries, unanswered,
    documentTitle, captionTitle, servedPhrase, preamble, responseParts, itemsHtml, sectionHeading, verification
  };
});
