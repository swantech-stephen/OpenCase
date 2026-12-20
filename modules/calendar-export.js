// The case's dates as an iCalendar (.ics) file (issue #96), for Google Calendar, Outlook or Apple Calendar:
//   - when our responses to the other side's discovery are due (one event per kind and due date, from Actions required);
//   - the clerk calendar: hearings, deadlines and other dates found in court documents.
// Each event has a fixed UID made from the case and the event, so importing a newer export updates the
// entries instead of adding copies. No DOM code: shared with the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CalendarExport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const actionItems = () => (isNode ? require("./get-action-items") : self.ActionItems);
  const clerkDates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  // The last day to file each count (#449); absent in a page that didn't load it
  const limitationEvents = caseData => { try { const L = isNode ? require("./limitations") : self.Limitations; return L ? L.events(caseData) : []; } catch { return []; } };

  // Every other deadline SuperSuit tracks (deadline-rules.js): the answer, the notice of appeal, experts, replies…
  const deadlineRules = () => { try { return isNode ? require("./deadline-rules") : self.DeadlineRules; } catch { return null; } };

  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  /** Text escaped for an iCalendar value */
  const escapeText = v => str(v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

  /** Lines longer than 75 octets folded as RFC 5545 asks (continuation lines start with a space) */
  function fold(line) {
    const bytes = s => new TextEncoder().encode(s).length;
    if (bytes(line) <= 75) return line;
    const out = [];
    let current = "";
    for (const ch of line) {
      if (bytes(current + ch) > (out.length ? 74 : 75)) { out.push(current); current = ""; }
      current += ch;
    }
    out.push(current);
    return out.join("\r\n ");
  }

  /** A short stable hash (FNV-1a) for UIDs */
  function hash(text) {
    let h = 0x811c9dc5;
    for (const ch of str(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }

  const slug = text => str(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

  function caseTitle(caseData) {
    const info = caseData?.caseInfo || {};
    const p = str(info.plaintiff).trim();
    const d = str(info.defendant).trim();
    return p || d ? `${p || "Plaintiff"} v. ${d || "Defendant"}` : "Untitled case";
  }

  /** What identifies the case in UIDs: its case number when it has one, else the parties */
  function caseKey(caseData) {
    const info = caseData?.caseInfo || {};
    return slug(info.caseNo || info.caseNumber) || slug(caseTitle(caseData)) || "case";
  }

  const ymd = iso => iso.replace(/-/g, "");
  const nextDay = iso => clerkDates().addDays(iso, 1);
  const stamp = date => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

  /** Our response deadlines: one event per kind of discovery and due date */
  function responseEvents(caseData, now) {
    const groups = actionItems().build(caseData, { now }).filter(g => g.type === "DISCOVERY_UNANSWERED");
    const events = [];
    for (const group of groups) {
      const byDue = new Map();
      for (const item of group.items) if (item.dueOn) (byDue.get(item.dueOn) || byDue.set(item.dueOn, []).get(item.dueOn)).push(item);
      for (const [due, items] of byDue) {
        const spec = actionItems().KINDS.find(k => k.kind === group.kind) || {};
        const n = items.length;
        const what = n === 1 ? `1 ${spec.noun || "request"}` : `${n} ${spec.plural || "requests"}`;
        const moved = items[0].dueMovedFrom ? `The due date moved from ${items[0].dueMovedFrom} (${items[0].dueMovedReason}) to the next court day.` : "";
        events.push({
          uid: `response-${group.kind}-${due}`,
          kind: group.kind, // "timeline" is requests for admission
          date: due,
          title: `Response due: ${what}`,
          description: [
            `Our response to ${what} the other side served is due.`,
            group.kind === "timeline" ? "Requests for admission not answered in time may be deemed admitted." : "",
            moved,
            ...items.map(i => `- ${i.label}${i.text ? `: ${i.text}` : ""}`),
          ].filter(Boolean).join("\n"),
          alarmDays: 3,
        });
      }
    }
    return events;
  }

  /** The clerk calendar's events */
  function clerkEvents(caseData) {
    const list = Array.isArray(caseData?.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [];
    const seen = new Map(); // two events alike in every part still need different UIDs, or calendars keep only one
    return list.filter(e => e && ISO.test(str(e.date))).map(e => ({
      uid: (base => { const n = (seen.get(base) || 0) + 1; seen.set(base, n); return n > 1 ? `${base}-${n}` : base; })(`clerk-${hash(`${e.type}|${e.date}|${e.sourceDocId || ""}|${e.title}`)}`),
      date: e.date,
      time: /^\d{2}:\d{2}$/.test(str(e.time)) ? e.time : "",
      title: str(e.title) || str(e.type) || "Court date",
      location: str(e.location),
      description: [
        e.type ? `Type: ${e.type}` : "",
        str(e.notes),
        e.sourceDocName ? `From: ${e.sourceDocName}${e.sourcePage ? `, page ${e.sourcePage}` : ""}` : "",
        e.sourceQuote ? `"${e.sourceQuote}"` : "",
      ].filter(Boolean).join("\n"),
      alarmDays: /deadline/i.test(str(e.type)) ? 3 : 1,
    }));
  }

  /** What someone promised (Call notes, #1179), on the day it was promised by */
  function promiseEvents(caseData) {
    const list = Array.isArray(caseData?.correspondence) ? caseData.correspondence : [];
    return list.filter(e => e && str(e.promised).trim() && ISO.test(str(e.followUp))).map(e => ({
      uid: `promise-${hash(`${e.id}|${e.followUp}`)}`,
      date: e.followUp,
      title: `Promised by today${e.with ? `: ${str(e.with)}` : ""}`,
      description: [`${e.with ? str(e.with) : "They"} promised: ${str(e.promised)}`, e.date ? `On the ${str(e.method).toLowerCase() || "contact"} of ${e.date}${e.time ? ` at ${e.time}` : ""}.` : ""].filter(Boolean).join("\n"),
      alarmDays: 0,
    }));
  }

  /**
   * The rest of the case's deadlines from deadline-rules.js. Discovery responses, clerk calendar dates and
   * filing limits already have their own events, so they are left out here and never listed twice.
   */
  function ruleEvents(caseData, now) {
    const rules = deadlineRules();
    if (!rules || typeof rules.list !== "function") return [];
    let list = [];
    try { list = rules.list(caseData, { now }); } catch { return []; }
    const seen = new Set();
    return list.filter(e => e && !e.done && ISO.test(str(e.due)) && e.type !== "response" && e.kind !== "clerk" && e.type !== "limitations" && e.kind !== "limitations")
      .map(e => {
        let uid = `rule-${str(e.id).replace(/[^A-Za-z0-9_.-]/g, "-") || hash(`${e.title}|${e.due}`)}`;
        while (seen.has(uid)) uid += "-x";
        seen.add(uid);
        const steps = Array.isArray(e.steps) ? e.steps.map(str).filter(Boolean) : [];
        return {
          uid, date: e.due,
          title: str(e.title) || "Deadline",
          description: [e.rule ? `Rule: ${e.rule}` : "", e.warning ? str(e.warning) : "", ...steps.map(x => `- ${x}`)].filter(Boolean).join("\n"),
          alarmDays: 3,
        };
      });
  }

  /**
   * The .ics text and a summary: { ics, count, responses, clerk }. `appUrl` is the address of the case in
   * SuperSuit, added to each event; `now` sets today and the time stamp.
   */
  function buildIcs(caseData, { now = new Date(), appUrl = "" } = {}) {
    const responses = responseEvents(caseData, now);
    const clerk = clerkEvents(caseData);
    const limits = limitationEvents(caseData);
    const promises = promiseEvents(caseData);
    const rules = ruleEvents(caseData, now);
    const title = caseTitle(caseData);
    const key = caseKey(caseData);
    // Increases with every export, so calendars that compare versions take the newer copy
    const sequence = Math.max(0, Math.floor((now.getTime() - Date.UTC(2020, 0, 1)) / 60000));
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//SuperSuit//Case calendar//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeText(`SuperSuit: ${title}`)}`,
    ];
    for (const e of [...responses, ...clerk, ...limits, ...rules, ...promises].sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))) {
      const description = [`Case: ${title}`, e.description, appUrl ? `Open the case in SuperSuit: ${appUrl}` : ""].filter(Boolean).join("\n\n");
      lines.push(
        "BEGIN:VEVENT",
        `UID:opencase-${key}-${e.uid}@opencase`,
        `DTSTAMP:${stamp(now)}`,
        `SEQUENCE:${sequence}`,
        ...(e.time
          ? [`DTSTART:${ymd(e.date)}T${e.time.replace(":", "")}00`, "DURATION:PT1H"]
          : [`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.date))}`]),
        `SUMMARY:${escapeText(e.title)}`,
        `DESCRIPTION:${escapeText(description)}`,
        ...(e.location ? [`LOCATION:${escapeText(e.location)}`] : []),
        ...(appUrl ? [`URL:${appUrl}`] : []),
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeText(e.title)}`,
        `TRIGGER:-P${e.alarmDays}D`,
        "END:VALARM",
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR");
    return { ics: lines.map(fold).join("\r\n") + "\r\n", count: responses.length + clerk.length + limits.length + rules.length + promises.length, responses: responses.length, clerk: clerk.length, limitations: limits.length, deadlines: rules.length, promises: promises.length };
  }

  /** Every dated event, soonest first: our response deadlines and the clerk calendar (used by the email digest) */
  function events(caseData, { now = new Date() } = {}) {
    return [...responseEvents(caseData, now), ...clerkEvents(caseData), ...limitationEvents(caseData), ...ruleEvents(caseData, now), ...promiseEvents(caseData)].sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
  }

  return { escapeText, fold, caseKey, caseTitle, buildIcs, events };
});
