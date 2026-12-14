// Everything that needs the user's attention, built from the case: exhibits without a description, and
// discovery the other side served on us that we have not responded to yet.
//
// Pure logic with no DOM code, so the browser (window.ActionItems, window.getActionItems), the tests and any
// Node code share the same rules. Whether an item is "theirs" and still waiting comes from PartySide.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./party-side"));
  else {
    root.ActionItems = factory(root.PartySide);
    // The render code calls this with no arguments; it reads the live case
    root.getActionItems = function getActionItems() {
      return root.ActionItems.build(root.caseData, { roman: root.getRoman });
    };
  }
})(typeof self !== "undefined" ? self : this, function (PartySide) {
  const caseDocs = () => (typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs);
  const clerkDates = () => (typeof module === "object" && module.exports ? require("./clerk-dates") : self.ClerkDates);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const DEFAULT_RESPONSE_DAYS = 30;
  const DUE_SOON_DAYS = 7;
  const EXCERPT_LENGTH = 140;

  /**
   * The kinds of discovery served on us. `list` is the array in the case, `statusKind` the name PartySide uses,
   * and `draftKind` what draftDiscoveryResponses() is called with (null when nothing can draft it).
   */
  const KINDS = [
    { kind: "interrogatories", list: "interrogatories", statusKind: "interrogatories", draftKind: "interrogatories",
      noun: "interrogatory", plural: "interrogatories", itemLabel: "Interrogatory", needs: "answers", needsOne: "an answer" },
    { kind: "documentRequests", list: "documentRequests", statusKind: "documentRequests", draftKind: "documentRequests",
      noun: "request for production", plural: "requests for production", itemLabel: "Request", needs: "a response", needsOne: "a response" },
    { kind: "timeline", list: "timeline", statusKind: "timeline", draftKind: "admissions",
      noun: "request for admission", plural: "requests for admission", itemLabel: "Request for admission", needs: "a response", needsOne: "a response" },
    { kind: "counts", list: "counts", statusKind: "counts", draftKind: null,
      noun: "count", plural: "counts", itemLabel: "Count", needs: "an answer", needsOne: "an answer" }
  ];

  const str = (value) => String(value == null ? "" : value);

  function excerpt(text) {
    const flat = str(text).replace(/#\[([^\]]+)\]/g, "$1").replace(/\s+/g, " ").trim();
    return flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…` : flat;
  }

  /** Midnight UTC of a day, from a YYYY-MM-DD string, a date like "Oct 12, 2025", or a Date. null if unreadable. */
  function parseDay(value) {
    if (value == null || value === "") return null;
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const text = str(value).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(text);
    if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return null;
    return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }

  const toIsoDay = (utcMs) => new Date(utcMs).toISOString().slice(0, 10);

  /** Days to respond: a positive whole number from the case settings if there is one, otherwise 30 */
  function responseDays(data) {
    const places = [data && data.settings, data && data.caseInfo, data];
    for (const place of places) {
      if (!place || typeof place !== "object") continue;
      for (const key of ["responseDeadlineDays", "responseDays"]) {
        const n = Number(place[key]);
        if (Number.isFinite(n) && n > 0) return Math.round(n);
      }
    }
    // Otherwise the rule of the case's jurisdiction (30 days when unknown)
    const jurisdictions = typeof module === "object" && module.exports ? require("./jurisdictions") : self.Jurisdictions;
    return jurisdictions ? jurisdictions.responseDays(jurisdictions.forCase(data)) : DEFAULT_RESPONSE_DAYS;
  }

  /** The date an item was served: its own `servedOn`, else one for its whole set (data.servedOn[kind]) */
  function servedOnOf(item, kind, data) {
    const own = parseDay(item && item.servedOn);
    if (own != null) return own;
    const set = data && data.servedOn && typeof data.servedOn === "object" ? data.servedOn[kind] : null;
    return parseDay(set);
  }

  /** An extension the parties agreed to or the court granted: the item's own `extendedTo`, else data.extendedTo[kind] */
  function extendedToOf(item, kind, data) {
    const own = parseDay(item && item.extendedTo);
    if (own != null) return own;
    const set = data && data.extendedTo && typeof data.extendedTo === "object" ? data.extendedTo[kind] : null;
    return parseDay(set);
  }

  /**
   * How an item stands against its due date: { dueOn, daysLeft, urgency } where urgency is overdue | soon | later | none.
   * With an `extendedTo` day the response is due then instead (and the item has extended: true).
   * A due date on a weekend or court holiday moves to the next court day (O.C.G.A. § 1-3-1(d)(3), Fed. R. Civ. P. 6(a));
   * then the item also has dueMovedFrom (the counted day) and dueMovedReason ("a Saturday", "Memorial Day").
   */
  function dueInfo(servedOn, days, today, extendedTo = null) {
    if (extendedTo != null) {
      const roll = clerkDates().rollToCourtDay(toIsoDay(extendedTo));
      const daysLeft = Math.round((parseDay(roll.date) - today) / DAY_MS);
      return { dueOn: roll.date, daysLeft, urgency: daysLeft < 0 ? "overdue" : daysLeft <= DUE_SOON_DAYS ? "soon" : "later", extended: true };
    }
    if (servedOn == null) return { dueOn: null, daysLeft: null, urgency: "none" };
    const counted = toIsoDay(servedOn + days * DAY_MS);
    const roll = clerkDates().rollToCourtDay(counted);
    const daysLeft = Math.round((parseDay(roll.date) - today) / DAY_MS);
    const urgency = daysLeft < 0 ? "overdue" : daysLeft <= DUE_SOON_DAYS ? "soon" : "later";
    const info = { dueOn: roll.date, daysLeft, urgency };
    if (roll.rolled) Object.assign(info, { dueMovedFrom: counted, dueMovedReason: roll.reason });
    return info;
  }

  /** Soonest due first, then undated items in their order in the case */
  function byDue(a, b) {
    if (a.dueOn && b.dueOn) return a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.index - b.index;
    if (a.dueOn) return -1;
    if (b.dueOn) return 1;
    return a.index - b.index;
  }

  function itemLabel(spec, item, number, index, roman) {
    if (spec.kind === "counts") return `Count ${roman ? roman(index + 1) : index + 1}${str(item.title).trim() ? ` – ${str(item.title).trim()}` : ""}`;
    if (spec.kind === "timeline") return `${spec.itemLabel}${str(item.date).trim() ? `, ${str(item.date).trim()}` : ""}`;
    return `${spec.itemLabel} No. ${number}`;
  }

  function itemText(spec, item) {
    if (spec.kind === "counts") return excerpt(item.description);
    if (spec.kind === "timeline") return excerpt(item.event);
    return excerpt(item.text);
  }

  /** One group of unanswered items of one kind, or null when there are none */
  function buildGroup(spec, data, today, days, roman) {
    const role = data.partyRole;
    const items = Array.isArray(data[spec.list]) ? data[spec.list] : [];

    // Discovery numbers run separately for each side, as they do in the lists
    const seen = { ours: 0, theirs: 0 };
    const waiting = [];
    items.forEach((item, index) => {
      if (!item || typeof item !== "object") return;
      const ours = PartySide.isOurs(item, role);
      const number = ++seen[ours ? "ours" : "theirs"];
      if (!ours && PartySide.awaitingResponse(spec.statusKind, item)) waiting.push({ item, index, number });
    });
    if (!waiting.length) return null;

    const entries = waiting.map(({ item, index, number }) => {
      const servedOn = servedOnOf(item, spec.kind, data);
      // Extra days for the way it was served (mail and the like) where the court's rule adds them (issue #273)
      const jurisdictions = typeof module === "object" && module.exports ? require("./jurisdictions") : self.Jurisdictions;
      const extra = item.serviceMethod && jurisdictions ? jurisdictions.serviceExtra(jurisdictions.forCase(data), String(item.serviceMethod)) : null;
      const due = dueInfo(servedOn, days + (extra ? extra.days : 0), today, extendedToOf(item, spec.kind, data));
      return {
        index,
        label: itemLabel(spec, item, number, index, roman),
        text: itemText(spec, item),
        servedOn: servedOn == null ? null : toIsoDay(servedOn),
        ...due
      };
    }).sort(byDue);

    const overdue = entries.filter(entry => entry.urgency === "overdue").length;
    const dueSoon = entries.filter(entry => entry.urgency === "soon").length;
    const n = entries.length;
    return {
      type: "DISCOVERY_UNANSWERED",
      kind: spec.kind,
      draftKind: spec.draftKind,
      count: n,
      noun: n === 1 ? spec.noun : spec.plural,
      title: `${n} ${n === 1 ? spec.noun : spec.plural} ${n === 1 ? "needs" : "need"} ${n === 1 ? spec.needsOne : spec.needs}`,
      items: entries,
      dueOn: entries.find(entry => entry.dueOn)?.dueOn || null,
      dueMovedFrom: entries.find(entry => entry.dueOn)?.dueMovedFrom || null,
      dueMovedReason: entries.find(entry => entry.dueOn)?.dueMovedReason || "",
      overdue,
      dueSoon,
      // Requests for admission nobody answers in time are treated as admitted (O.C.G.A. § 9-11-36(a)(2)), so
      // they are pinned above the other discovery and say when that happens
      deemedAdmittedRisk: spec.kind === "timeline" && overdue > 0,
      ...(spec.kind === "timeline" ? { pinned: true, deemedOn: entries.find(entry => entry.dueOn)?.dueOn || null } : {})
    };
  }

  /** Soonest-due group first. Groups with no due date follow, in the order of KINDS. */
  function groupOrder(a, b) {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (a.dueOn && b.dueOn) return a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0;
    if (a.dueOn) return -1;
    if (b.dueOn) return 1;
    return 0;
  }

  /**
   * Our requests for admission the other side let pass without a response: deemed admitted once the response day
   * (after court-day rolling, or an extension) has passed. A group { type: "DEEMED_ADMITTED", items } or null.
   * Each item has { index, label, text, dueOn }.
   */
  function deemedAdmissions(data, { today, days } = {}) {
    if (!data || typeof data !== "object") return null;
    const now = today == null ? parseDay(new Date()) : today;
    const span = days == null ? responseDays(data) : days;
    const role = data.partyRole;
    const items = Array.isArray(data.timeline) ? data.timeline : [];
    const out = [];
    items.forEach((item, index) => {
      if (!item || typeof item !== "object" || !PartySide.isOurs(item, role)) return;
      const status = str(item.status).trim();
      if ((status && status !== "Pending") || str(item.response).trim()) return;
      const servedOn = servedOnOf(item, "timeline", data);
      if (servedOn == null) return;      // never served: just a chronology fact
      const due = dueInfo(servedOn, span, now, extendedToOf(item, "timeline", data));
      if (due.daysLeft == null || due.daysLeft >= 0) return;
      out.push({ index, label: itemLabel(KINDS[2], item, 0, index), text: itemText(KINDS[2], item), servedOn: toIsoDay(servedOn), ...due });
    });
    if (!out.length) return null;
    const n = out.length;
    return {
      type: "DEEMED_ADMITTED",
      kind: "timeline",
      count: n,
      title: `${n} of our requests for admission went unanswered: deemed admitted`,
      items: out
    };
  }

  /** The response we record when one of our requests is treated as admitted for want of an answer */
  function deemedResponse(dueOn) {
    const d = parseDay(dueOn);
    const when = d == null ? "" : new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    return `Deemed admitted: no answer or objection was served${when ? ` by ${when}` : " in time"} (O.C.G.A. § 9-11-36(a)(2)).`;
  }

  /**
   * Action items for a case: discovery groups first (unanswered requests served on us, soonest due first), then
   * one entry per exhibit that has no description. `opts.now` sets today for the due dates; `opts.roman` turns a
   * count number into a numeral.
   */
  function build(data, opts = {}) {
    if (!data || typeof data !== "object") return [];
    const today = parseDay(opts.now == null ? new Date() : opts.now);
    const days = responseDays(data);

    const discovery = KINDS
      .map(spec => buildGroup(spec, data, today, days, opts.roman))
      .filter(Boolean)
      .sort(groupOrder);
    const deemed = deemedAdmissions(data, { today, days });
    if (deemed) discovery.splice(discovery.findIndex(g => !g.pinned) < 0 ? discovery.length : discovery.findIndex(g => !g.pinned), 0, deemed);

    const exhibits = [];
    caseDocs().exhibits(data).forEach((ex, idx) => {
      if (!ex.userDescription || ex.userDescription.trim() === "") {
        exhibits.push({
          type: "EXHIBIT_DESCRIPTION_MISSING",
          exhibitIndex: idx,
          exhibitId: ex.id,
          // Grouped exhibits keep the file name on each page, not on the exhibit
          sourceFile: ex.sourceFile || ex.pages?.[0]?.sourceFile || "",
          title: `Add user description to ${ex.id}`
        });
      }
    });

    return [...discovery, ...exhibits];
  }

  return { KINDS, DEFAULT_RESPONSE_DAYS, DUE_SOON_DAYS, parseDay, responseDays, dueInfo, deemedAdmissions, deemedResponse, build };
});
