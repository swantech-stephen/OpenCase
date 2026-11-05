// Which side served or asserted an item, and whose turn it is to respond.
//
// Every count, chronology (admission) item, interrogatory and request for production carries
// `servedBy`: "PLAINTIFF" or "DEFENDANT", the party that propounded or asserted it. The actual party is stored,
// never "ours" or "theirs", so the meaning survives switching `caseData.partyRole`. "Ours" and "theirs" are
// worked out here from the role. Pure logic with no DOM code, so the browser (window.PartySide), the tests
// and normalize-case-data.js all use the same rules.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PartySide = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PLAINTIFF = "PLAINTIFF";
  const DEFENDANT = "DEFENDANT";
  const SIDES = [PLAINTIFF, DEFENDANT];
  const DISCOVERY_KINDS = ["interrogatories", "documentRequests"];

  /** Response status of an interrogatory or request for production (`status` on the item) */
  const DISCOVERY_STATUS_LABELS = {
    interrogatories: { Pending: "Not yet answered", Answered: "Answered", Objection: "Objected" },
    documentRequests: { Pending: "Not yet produced", Produced: "Produced", Objection: "Objected" }
  };

  const str = (value) => String(value == null ? "" : value);

  /** "PLAINTIFF" or "DEFENDANT" for any spelling of a side, otherwise `fallback` (default null) */
  function normalizeSide(value, fallback = null) {
    const side = str(value).trim().toUpperCase();
    return SIDES.includes(side) ? side : fallback;
  }

  /** The side the user is on. Anything but DEFENDANT means plaintiff, as everywhere else in the app. */
  function ourSide(partyRole) {
    return normalizeSide(partyRole) === DEFENDANT ? DEFENDANT : PLAINTIFF;
  }

  function oppositeSide(side) {
    return normalizeSide(side) === DEFENDANT ? PLAINTIFF : DEFENDANT;
  }

  const theirSide = (partyRole) => oppositeSide(ourSide(partyRole));

  /** The side an item belongs to. An item saved before this field existed counts as ours. */
  function sideOf(item, partyRole) {
    return normalizeSide(item && item.servedBy) || ourSide(partyRole);
  }

  const isOurs = (item, partyRole) => sideOf(item, partyRole) === ourSide(partyRole);
  const isTheirs = (item, partyRole) => !isOurs(item, partyRole);

  /** "Plaintiff's" or "Defendant's" */
  function possessive(side) {
    return normalizeSide(side) === DEFENDANT ? "Defendant's" : "Plaintiff's";
  }

  /** "ours" or "the other side's" */
  function ownership(side, partyRole) {
    return normalizeSide(side) === ourSide(partyRole) ? "ours" : "the other side's";
  }

  /** "Plaintiff's (ours)" or "Defendant's (the other side's)" */
  function label(side, partyRole) {
    return `${possessive(side)} (${ownership(side, partyRole)})`;
  }

  /** Items on one side. `filter` is "ours", "theirs" or anything else for all of them. */
  function filterBySide(items, filter, partyRole) {
    const list = Array.isArray(items) ? items : [];
    if (filter === "ours") return list.filter(item => isOurs(item, partyRole));
    if (filter === "theirs") return list.filter(item => isTheirs(item, partyRole));
    return list.slice();
  }

  function sideCounts(items, partyRole) {
    const list = Array.isArray(items) ? items : [];
    const ours = list.filter(item => isOurs(item, partyRole)).length;
    return { all: list.length, ours, theirs: list.length - ours };
  }

  /**
   * The side a new item starts on. Counts are complaint counts, so they start as the plaintiff's. Discovery and
   * chronology items start as ours, unless they come out of something the other side filed or served (an
   * uploaded discovery document or the answer), which starts as theirs.
   */
  function defaultSide(kind, partyRole, source) {
    if (kind === "counts") return PLAINTIFF;
    return source === "upload" || source === "answer" ? theirSide(partyRole) : ourSide(partyRole);
  }

  // --- Response status -----------------------------------------------------------------------------

  /** Status values for a discovery kind, in menu order: [{ value, label }] */
  function discoveryStatusOptions(kind) {
    const labels = DISCOVERY_STATUS_LABELS[kind] || DISCOVERY_STATUS_LABELS.interrogatories;
    return Object.entries(labels).map(([value, text]) => ({ value, label: text }));
  }

  /** The status that says a response was given: Answered for interrogatories, Produced for requests */
  function respondedStatus(kind) {
    return kind === "documentRequests" ? "Produced" : "Answered";
  }

  function normalizeDiscoveryStatus(kind, status, response) {
    const labels = DISCOVERY_STATUS_LABELS[kind] || DISCOVERY_STATUS_LABELS.interrogatories;
    const value = str(status).trim();
    if (Object.prototype.hasOwnProperty.call(labels, value)) return value;
    return str(response).trim() ? respondedStatus(kind) : "Pending";
  }

  function discoveryStatusLabel(kind, status) {
    const labels = DISCOVERY_STATUS_LABELS[kind] || DISCOVERY_STATUS_LABELS.interrogatories;
    return labels[status] || labels.Pending;
  }

  /** True while nobody has responded to the item yet. `kind` is "counts", "timeline" or a discovery kind. */
  function awaitingResponse(kind, item) {
    if (!item || typeof item !== "object") return kind === "timeline";
    if (kind === "counts") return !str(item.answer).trim();
    if (kind === "timeline") return (item.status || "Pending") === "Pending";
    return normalizeDiscoveryStatus(kind, item.status, item.response) === "Pending";
  }

  /** The other side's items that we still have to admit, answer or produce */
  function awaitingOurResponse(kind, items, partyRole) {
    return filterBySide(items, "theirs", partyRole).filter(item => awaitingResponse(kind, item));
  }

  /**
   * The counts the complaint states, and the answer responds to one by one: the plaintiff's. A count the
   * defendant brought as a counterclaim is not one of them. A count with no side is the plaintiff's.
   */
  function complaintCounts(counts) {
    return (Array.isArray(counts) ? counts : []).filter(count => count && typeof count === "object" && normalizeSide(count.servedBy, PLAINTIFF) === PLAINTIFF);
  }

  /** Our items that the other side has not yet responded to */
  function awaitingTheirResponse(kind, items, partyRole) {
    return filterBySide(items, "ours", partyRole).filter(item => awaitingResponse(kind, item));
  }

  // --- Saved cases ----------------------------------------------------------------------------------

  /** A count the defendant brought, written as a counterclaim, belongs to the defendant */
  const isCounterclaimTitle = (title) => /^\s*counter-?claim\b/i.test(str(title));

  /**
   * Gives every count, timeline item, interrogatory and request for production a `servedBy`, and every
   * discovery item a response `status`. Values already there are kept. Items from before the field existed
   * start as: counts, the plaintiff's (the defendant's if titled as a counterclaim); everything else, ours.
   * A timeline entry saved as a bare string becomes an object. Mutates and returns `data`.
   */
  function migrateCaseData(data) {
    if (!data || typeof data !== "object") return data;
    const ours = ourSide(data.partyRole);

    if (Array.isArray(data.counts)) {
      data.counts.forEach(count => {
        if (!count || typeof count !== "object") return;
        count.servedBy = normalizeSide(count.servedBy) || (isCounterclaimTitle(count.title) ? DEFENDANT : PLAINTIFF);
      });
    }

    if (Array.isArray(data.timeline)) {
      data.timeline = data.timeline.map(entry => {
        const item = entry && typeof entry === "object"
          ? entry
          : { date: "", event: str(entry), status: "Pending", response: "" };
        item.servedBy = normalizeSide(item.servedBy) || ours;
        return item;
      });
    }

    DISCOVERY_KINDS.forEach(kind => {
      if (!Array.isArray(data[kind])) return;
      data[kind].forEach(item => {
        if (!item || typeof item !== "object") return;
        item.servedBy = normalizeSide(item.servedBy) || ours;
        item.status = normalizeDiscoveryStatus(kind, item.status, item.response);
      });
    });
    return data;
  }

  return {
    PLAINTIFF, DEFENDANT, SIDES, DISCOVERY_KINDS, DISCOVERY_STATUS_LABELS,
    normalizeSide, ourSide, theirSide, oppositeSide, sideOf, isOurs, isTheirs,
    possessive, ownership, label, filterBySide, sideCounts, defaultSide,
    discoveryStatusOptions, respondedStatus, normalizeDiscoveryStatus, discoveryStatusLabel,
    awaitingResponse, awaitingOurResponse, awaitingTheirResponse, complaintCounts, migrateCaseData
  };
});
