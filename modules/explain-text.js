// Plain-language "Explain this" (issue #283): any legal text (an order, a rule, their motion) explained for the
// person reading it, with what it means for them, what they must do, and the deadline it creates. The AI only reads
// the deadline's rule out of the text ("within 14 days after service"); the date itself is counted here with the
// court-day rules in clerk-dates.js, and a stated date is kept only when it is written in the text. Pure logic shared
// by the browser and the tests.
//
//   ExplainText.SCHEMA / buildMessages(text, opts)  ->  the AI request
//   ExplainText.normalize(raw, text)                ->  { plain, forYou, mustDo[], terms[], deadline|null }
//   ExplainText.countDeadline(deadline, startIso)   ->  the deadline with its date counted from a start date
//   ExplainText.calendarEvent(deadline, opts)       ->  a court-calendar event (caseData.clerkCalendarEvents)
//   ExplainText.addToCalendar(caseData, event)      ->  true when added, false when it is already there
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExplainText = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const dates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v));
  const squash = t => str(t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
  const MAX_TEXT = 12000;
  const DISCLAIMER = "This is general information to help you understand the text, not legal advice. Check the rule or order itself, and talk to a lawyer if you can.";

  const SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["plain", "forYou", "mustDo", "terms", "deadline"],
    properties: {
      plain: { type: "string", description: "What the text says, in plain words a non-lawyer understands. A few sentences." },
      forYou: { type: "string", description: "What it means for the reader's side of the case. Empty when it doesn't affect them." },
      mustDo: { type: "array", items: { type: "string" }, description: "What the reader must do because of it, each a short instruction. Empty when nothing." },
      terms: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["term", "meaning"], properties: { term: { type: "string" }, meaning: { type: "string" } } },
        description: "Legal terms in the text, each explained in one plain sentence."
      },
      deadline: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "what", "date", "amount", "unit", "business", "direction", "from", "startDate", "quote"],
        properties: {
          kind: { type: "string", enum: ["none", "date", "counted"], description: "none: the text sets no deadline. date: it states the date. counted: it gives a number of days (weeks, months) from an event." },
          what: { type: "string", description: "What must be done by the deadline, e.g. 'File a response to the motion'." },
          date: { type: "string", description: "kind date: the date as YYYY-MM-DD, exactly as the text states it. Otherwise empty." },
          amount: { type: "number", description: "kind counted: how many days, weeks or months. Otherwise 0." },
          unit: { type: "string", enum: ["day", "week", "month"] },
          business: { type: "boolean", description: "True only when the text says business or court days." },
          direction: { type: "number", enum: [1, -1], description: "1 for 'within N days after', -1 for 'at least N days before'." },
          from: { type: "string", description: "What it is counted from, e.g. 'service of the motion', 'entry of this order', 'the hearing'." },
          startDate: { type: "string", description: "The date it is counted from as YYYY-MM-DD, only when the text states that date. Otherwise empty." },
          quote: { type: "string", description: "The words of the text that set the deadline, copied exactly." }
        }
      }
    }
  };

  function buildMessages(text, { role = "", jurisdiction = "", today = "", source = "", language = "" } = {}) {
    const clipped = str(text).slice(0, MAX_TEXT);
    const who = role ? `The reader is the ${role} in the case${jurisdiction ? `, in ${jurisdiction}` : ""}.` : jurisdiction ? `The case is in ${jurisdiction}.` : "";
    return [
      {
        role: "system",
        content: [
          "You explain legal text in plain English to someone who may be representing themselves.",
          who,
          "Say what the text says, what it means for the reader, and what they must do. Use short sentences and everyday words; explain each legal term you keep.",
          "Explain only what the text itself says. Don't add rules, deadlines or consequences it doesn't state, and don't give advice about what strategy to choose.",
          "Deadline: report one only when the text sets it. For a stated date give it as YYYY-MM-DD. For 'within 14 days after service' give amount 14, unit day, direction 1, and what it is counted from;",
          "give startDate only when the text states that date. Never work out the date yourself. Copy the words that set it into quote, exactly.",
          "If the text sets no deadline, kind is none.",
          today ? `Today is ${today}.` : "",
          language ? `Write plain, mustDo and the term meanings in ${language}, for a reader of ${language}; keep quote in the text's own words.` : ""
        ].filter(Boolean).join(" ")
      },
      { role: "user", content: `${source ? `From: ${source}\n` : ""}Text to explain:\n"""\n${clipped}\n"""` }
    ];
  }

  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  /** The deadline with its date counted from startIso (or its own startDate). date stays empty without a start. */
  function countDeadline(deadline, startIso) {
    if (!deadline) return null;
    const d = { ...deadline };
    if (d.kind !== "counted") return d;
    const start = ISO.test(str(startIso)) ? startIso : d.startDate;
    if (!ISO.test(str(start)) || !(d.amount > 0)) return { ...d, date: "", counted: "", reason: "" };
    const out = dates().computeDeadline({ start, amount: d.amount, unit: d.unit, business: d.business, direction: d.direction });
    return out ? { ...d, startDate: start, date: out.date, counted: out.counted, reason: out.reason || "" } : { ...d, date: "" };
  }

  /** Cleans the AI's reply. The deadline is dropped when it can't be traced to the text. */
  function normalize(raw, text) {
    const r = raw && typeof raw === "object" ? raw : {};
    const list = v => (Array.isArray(v) ? v : []);
    const out = {
      plain: str(r.plain).trim(),
      forYou: str(r.forYou).trim(),
      mustDo: list(r.mustDo).map(s => str(s).trim()).filter(Boolean).slice(0, 12),
      terms: list(r.terms).filter(t => t && str(t.term).trim() && str(t.meaning).trim()).map(t => ({ term: str(t.term).trim(), meaning: str(t.meaning).trim() })).slice(0, 20),
      deadline: null
    };
    const d = r.deadline && typeof r.deadline === "object" ? r.deadline : null;
    const kind = d ? str(d.kind).trim().toLowerCase() : "";
    if (!d || !["date", "counted"].includes(kind)) return out;
    const source = squash(text);
    const quote = str(d.quote).trim();
    const quoted = quote && source.includes(squash(quote)) ? quote : "";
    const inText = iso => dates().findDates(str(text)).some(f => f.iso === iso);
    const deadline = {
      kind,
      what: str(d.what).trim() || "Deadline",
      quote: quoted,
      date: "",
      amount: 0, unit: "day", business: false, direction: 1,
      from: str(d.from).trim(),
      startDate: ISO.test(str(d.startDate)) && inText(d.startDate) ? d.startDate : ""
    };
    if (kind === "date") {
      // A stated date counts only when the text has it
      if (!ISO.test(str(d.date)) || !inText(d.date)) return out;
      deadline.date = d.date;
    } else {
      const amount = Math.round(Number(d.amount));
      if (!(amount > 0 && amount <= 400)) return out;
      // The number has to be in the text ("14" or "fourteen")
      const said = new RegExp(`\\b${amount}\\b`).test(str(text)) || (typeof dates().wordsToNumber === "function" && str(text).split(/[^A-Za-z-]+/).some(w => dates().wordsToNumber(w) === amount));
      if (!said || !quoted) return out;
      deadline.amount = amount;
      const unit = str(d.unit).trim().toLowerCase().replace(/s$/, "");
      deadline.unit = ["day", "week", "month"].includes(unit) ? unit : "day";
      deadline.business = d.business === true || /^(true|yes|1)$/i.test(str(d.business).trim());
      deadline.direction = Number(d.direction) < 0 || /^(before|-)/i.test(str(d.direction).trim()) ? -1 : 1;
    }
    out.deadline = countDeadline(deadline);
    return out;
  }

  /** The court-calendar event for a deadline that has a date */
  function calendarEvent(deadline, { source = "", page = "" } = {}) {
    if (!deadline || !ISO.test(str(deadline.date))) return null;
    const how = deadline.kind === "counted"
      ? `${deadline.amount} ${deadline.business ? "court " : ""}${deadline.unit}${deadline.amount === 1 ? "" : "s"} ${deadline.direction === -1 ? "before" : "after"} ${deadline.from || "the start"} (${deadline.startDate})${deadline.reason ? `; ${deadline.reason}` : ""}`
      : "";
    const event = {
      title: `Deadline: ${deadline.what}`.slice(0, 200),
      date: deadline.date,
      type: "Deadline",
      notes: [how ? `Counted: ${how}.` : "", "Added from Explain this; check it against the rule or order."].filter(Boolean).join(" ")
    };
    if (source) event.sourceDocName = source;
    if (page) event.sourcePage = page;
    if (deadline.quote) event.sourceQuote = deadline.quote;
    return event;
  }

  function addToCalendar(caseData, event) {
    if (!caseData || !event) return false;
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    if (caseData.clerkCalendarEvents.some(e => dates().isDuplicateEvent(e, event))) return false;
    caseData.clerkCalendarEvents.push(event);
    return true;
  }

  return { DISCLAIMER, MAX_TEXT, SCHEMA, buildMessages, normalize, countDeadline, calendarEvent, addToCalendar };
});
