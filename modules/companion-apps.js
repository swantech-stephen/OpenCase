// Companion apps (issue #1134): small phone apps SuperSuit hands out by QR code. Each installs from this computer,
// works with no signal (what's saved waits on the phone) and sends into a review inbox here; nothing reaches the
// case until the person accepts it. This is the shared part: the list of apps, the checks on what a phone sends,
// and the page, manifest and offline files for each app. The server side is companion-server.js, the phone side
// companion-phone.js (plus companion-<app>.js), the workspace side open-phone-apps.js and companion-inbox.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CompanionApps = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Each app: what it's for, the item kinds it sends, the file types it may send, and the extra fields it keeps.
  const SWEEP_BATCH = 20;
  const APPS = [
    {
      id: "scanner", name: "Scanner", icon: "▤",
      blurb: "Photograph papers (letters, notices, bills) into one clean PDF per document.",
      kinds: ["scan"], types: /^image\/(jpeg|png|webp|heic|heif)$/, maxFiles: 60, meta: ["pages", "readAs", "quick"],
      // quick scan (#1248) finds the paper's edges in the live camera view
      extra: ["doc-edges.js"]
    },
    {
      id: "share", name: "Share to SuperSuit", icon: "⇪", share: true,
      blurb: "Send screenshots, photos, PDFs, links and text from any app with the phone's Share button.",
      kinds: ["share"], maxFiles: 20, meta: ["url", "from"],
      types: /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf|video\/(mp4|quicktime|webm|3gpp)|audio\/(mpeg|mp4|aac|x-m4a|wav|x-wav|ogg|webm|amr)|text\/plain)$/
    },
    {
      id: "quicklog", name: "Quick log", icon: "◉", config: true,
      blurb: "One tap records something that keeps happening (a missed exchange, no heat, noise) with the time; each goes to the incident journal.",
      kinds: ["log"], types: /^image\/(jpeg|png|webp|heic|heif)$/, maxFiles: 4, meta: ["button"]
    },
    {
      id: "recorder", name: "Recorder", icon: "●", config: true,
      blurb: "Record audio or video of something as it happens; the phone fingerprints the file when you stop, so it can be shown unchanged.",
      kinds: ["recording"], maxFiles: 1, meta: ["sha256", "media", "seconds"],
      types: /^(audio\/(mpeg|mp4|aac|x-m4a|m4a|wav|x-wav|ogg|webm|amr|3gpp)|video\/(mp4|quicktime|webm|3gpp))$/
    },
    {
      id: "mail", name: "Mail and service", icon: "✉",
      blurb: "Log papers that came or that you sent, with a photo of the envelope or receipt, so the dates they start are on record.",
      kinds: ["mail"], maxFiles: 4, meta: ["direction", "paperKind", "method", "on", "party", "tracking"],
      types: /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/
    },
    {
      id: "receipts", name: "Receipts", icon: "$",
      blurb: "Snap a receipt or bill when you pay, with the amount; it goes to Payments with the photo as its proof, sorted for the year's totals.",
      kinds: ["receipt"], maxFiles: 4, meta: ["direction", "amount", "on", "vendor"],
      types: /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/
    },
    {
      // Its settings are the case's vehicles (Equipment), so the phone can offer them
      id: "mileage", name: "Mileage", icon: "⛟", config: true,
      blurb: "Log a drive when you make it: miles or odometer readings, from where to where and why; it goes to the vehicle log.",
      kinds: ["trip"], maxFiles: 2, meta: ["vehicleId", "vehicle", "miles", "start", "end", "on", "from", "to", "business"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Recovery diary (#1161): one entry a day of how an injury changed it
      id: "diary", name: "Recovery diary", icon: "♥",
      blurb: "Once a day: pain from 0 to 10, sleep, what you couldn't do or needed help with, missed work and care, with a photo if you like. It goes to the recovery diary.",
      kinds: ["diary"], maxFiles: 4, meta: ["on", "pain", "sleep", "missed", "couldnt", "help", "care"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Care visits (#1236): each visit as it happens, for the record of care (care-visits.js); offers the providers
      // already in the case
      id: "care", name: "Care visits", icon: "✚", config: true,
      blurb: "After each appointment: who you saw, what was done, the next appointment, what you paid and miles driven, with a photo of the visit summary or receipt. It goes to the record of care.",
      kinds: ["visit"], maxFiles: 4, meta: ["on", "provider", "careKind", "what", "nextOn", "nextTime", "nextWhat", "paid", "miles"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Exchange log (#1173): what happened at each parenting-time exchange, logged on the spot. Its settings are the
      // two parents' names, so the phone can say whose time it was; accepting it adds to the parenting time log
      id: "exchange", name: "Exchange log", icon: "⇄", config: true,
      blurb: "At each parenting-time exchange: on time, late, a no-show or changed by agreement, who did the hand-off, a note and a photo. It goes to the parenting time log.",
      kinds: ["exchange"], maxFiles: 4, meta: ["on", "time", "who", "outcome", "minutesLate", "handoff"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Move-in / move-out walkthrough (#1174): one room at a time, so a room saved is never lost; its items are the
      // text (JSON), each with the positions of its photos among the files
      id: "walkthrough", name: "Walkthrough", icon: "⌂", textMax: 20000,
      blurb: "Move-in or move-out: go room by room, mark each item OK, dirty, damaged or missing, and photograph it. It becomes a condition report, and a move-in next to a move-out.",
      kinds: ["room"], maxFiles: 30, meta: ["walkKey", "walkKind", "on", "address", "room"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Work hours clock (#1175): one punch at a time (clock in, break, back, clock out), each sent as it happens, so a
      // punch made without signal waits on the phone; accepting it adds it to the time log
      id: "clock", name: "Work hours", icon: "⏱",
      blurb: "Clock in, take a break, clock out: each tap is time-stamped, with the job and a note or photo if you like. Shows today's and this week's hours; it becomes a time log and a time sheet.",
      kinds: ["punch"], maxFiles: 2, meta: ["at", "punch", "job"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Repairs (#1180): a renter's problems, when each was reported and each follow-up; one entry at a time. Its
      // settings are the case's open problems, so the phone can report or follow up on one typed in SuperSuit
      id: "repairs", name: "Repairs", icon: "⚒", config: true,
      blurb: "A problem in your rental (heat, leak, mold, pests, a lock) with photos; when and how you reported it; and each visit after: still broken, partly fixed or fixed. It goes to Tenant repairs.",
      kinds: ["repair"], maxFiles: 6, meta: ["entry", "key", "room", "what", "severity", "startedOn", "on", "how", "result"],
      types: /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|quicktime|webm))$/
    },
    {
      // Farm log (#1181): field work, spraying, harvest, damage and animal treatments, made in the field. Its settings
      // are the farm's fields, animals on hand and products used, kept on the phone for no signal
      id: "farmlog", name: "Farm log", icon: "🌾", config: true, textMax: 2000,
      blurb: "In the field: spraying, planting, fertilizer, harvest, damage or an animal treatment, with the field or animals, the product and amount, a photo and a note. It goes to Fields and animals, and a spray to Pesticide records.",
      kinds: ["farm"], maxFiles: 4, meta: ["entry", "on", "time", "fieldId", "field", "acres", "crop", "product", "epaReg", "rate", "amount", "yieldText", "wind", "temp", "group", "tags", "dose", "route", "meatDays", "milkDays"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Stand board (#1314): at the stand, post a photo with a line on the channel board, mark an item sold out or
      // back, change a price. It touches only the channel board, so SuperSuit takes what it sends without asking.
      id: "stand", name: "Stand board", icon: "▦", config: true, configBytes: 60000, textMax: 400,
      blurb: "At the stand: post a photo and a line on your public screen, mark an item sold out or back, change a price, and tap what sold for your sales log.",
      kinds: ["boardpost", "boardprice", "sale"], maxFiles: 1, meta: ["postKind", "until", "item", "price", "unit", "soldOut", "qty", "paid", "on"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Home inventory (#1191): walk the home room by room; each item with photos of it, its serial label or the
      // receipt. Its settings are the rooms already used in Home inventory
      id: "inventory", name: "Home inventory", icon: "▣", config: true, textMax: 2000,
      blurb: "Walk your home with the phone: pick a room, photograph each item (and its label or receipt), and note what it is, when you got it and what it cost. It goes to Home inventory, for an insurance claim after a fire, flood or theft.",
      kinds: ["inventory"], maxFiles: 4, meta: ["key", "room", "what", "brand", "model", "serial", "boughtOn", "price", "qty"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Call notes (#1179): written right after a phone call; accepting it adds the call to Correspondence
      id: "calls", name: "Call notes", icon: "☎", textMax: 8000,
      blurb: "Right after a call: who called whom, when and for how long, what was said, and anything they promised with a date. It goes to Correspondence.",
      kinds: ["call"], maxFiles: 2, meta: ["direction", "with", "phone", "on", "time", "minutes", "promised", "promisedBy"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // Made per witness from their statement (People → Statement), not from the shelf; expires; perLink settings
      id: "witness", name: "Witness statement", icon: "✍", config: true, perLink: true, textMax: 60000,
      blurb: "A one-time link for a witness: they answer your questions in their own words, add photos or a voice recording, and can sign a declaration made from their answers.",
      kinds: ["statement"], maxFiles: 20, meta: ["personId", "signed", "place", "signedOn", "sha256", "signer"],
      types: /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|audio\/(mpeg|mp4|aac|x-m4a|m4a|wav|x-wav|ogg|webm|amr|3gpp)|video\/(mp4|quicktime|webm|3gpp))$/
    },
    {
      // Phone sweep: picks photos, screenshots, videos and texts exports on the phone itself, keeps the ones in the
      // case's dates (its settings) and sends them in batches; on the computer the same subagents as Search a phone
      // sift them, and the person ticks what to add. Each batch's file dates are its text (JSON), since meta is short
      id: "sweep", name: "Phone sweep", icon: "⌕", config: true, textMax: 8000,
      blurb: "Pick photos, screenshots and videos, or a texts export, on this phone. The ones in the case's dates go to SuperSuit, where the AI looks through them for anything about the case and you tick what to keep.",
      kinds: ["sweep"], maxFiles: SWEEP_BATCH, meta: ["sweepKey", "part", "batch", "batches", "picked"],
      types: /^(image\/(jpeg|png|webp|gif|heic|heif)|video\/(mp4|quicktime|webm|3gpp)|text\/(xml|plain|csv)|application\/(xml|json))$/
    },
    {
      // Read-only (#1168): the case's who, where and when, sent from SuperSuit as its settings. Sends nothing; never a
      // helper's link, since a helper can't see the case
      id: "card", name: "Case card", icon: "☰", config: true, noHelper: true, configBytes: 120000,
      blurb: "The case number, court, judge, each side's lawyer with tap-to-call, the next dates and who's who, kept on your phone for no signal.",
      kinds: [], maxFiles: 0, meta: []
    },
    {
      // Its settings are the packet for one hearing (Court day → Send to my phone); the exhibits' pages go with it
      id: "court", name: "Court day", icon: "⚖", config: true, packet: true, configBytes: 600000,
      blurb: "One hearing on your phone, ready with no signal: where and when, what to bring, your outline with a timer, the exhibits, common objections, and quick notes.",
      kinds: ["note"], maxFiles: 4, meta: ["hearingKey", "hearingTitle", "nextDate", "nextWhat"],
      types: /^image\/(jpeg|png|webp|heic|heif)$/
    },
    {
      // To check on the phone (#1229): a batch of fields the readers filled in, with their pages, sent from To check.
      // One answer (right or fixed) at a time comes back; accepting it marks the field checked in the case
      id: "check", name: "Check", icon: "✓", config: true, packet: true, configBytes: 400000,
      blurb: "In a spare minute: one field the readers filled in at a time, next to its page. Tap Right, type the right value, or skip. Nothing changes in the case until you accept the answers.",
      kinds: ["checked"], maxFiles: 0, meta: ["fieldId", "how", "value", "shown", "label", "cite", "other"],
      types: /^$/
    },
    {
      // Answers (#1234): the questions only you can answer (Questions for you) on the phone, answered in a spare
      // minute with no signal. Accepting an answer saves it on My statements, as if typed on the computer
      id: "answers", name: "Answers", icon: "?", config: true, configBytes: 120000,
      blurb: "The questions the AI asked you instead of guessing, one at a time. Tap a choice or type your answer, or skip. Answers are saved in the case once you accept them.",
      kinds: ["answer"], maxFiles: 0, meta: ["questionId", "question", "about"],
      types: /^$/
    }
  ];
  // The Mail app's choices; the ids are the service log's (ServiceLog.KINDS and METHODS)
  // Scanner's "What is it?": the reader on the computer that reads it when it's accepted (DocKinds' kinds)
  const SCAN_KINDS = [["paystub", "Pay stub"], ["bank", "Bank or card statement"], ["eob", "Medical bill or EOB"], ["lease", "Lease"], ["insurance", "Insurance declarations"],
    ["taxform", "Tax form (W-2, 1099, 1098)"], ["creditreport", "Credit report"], ["propertytax", "Property tax notice"], ["estimate", "Repair estimate"], ["collection", "Debt collector letter"], ["notice", "Notice or decision letter"], ["loanstatement", "Loan or mortgage statement"], ["utility", "Utility, phone or internet bill"], ["receipt", "Receipt"], ["mail", "Mail"], ["letter", "Letter or notice"], ["other", "Something else"]];
  const MAIL_KINDS = [
    ["complaint", "Complaint and summons"], ["interrogatories", "Interrogatories"], ["documentRequests", "Requests for production"],
    ["timeline", "Requests for admission"], ["motion", "Motion or brief"], ["subpoena", "Subpoena"], ["other", "Other paper"]
  ];
  const MAIL_METHODS = [
    ["certified", "Certified mail"], ["mail", "First-class mail"], ["personal", "Handed to me / by me"],
    ["electronic", "Email or e-filing"], ["substitute", "Left at the home"], ["other", "Some other way"]
  ];
  /** A helper's name as kept on their link (#1141): plain text, short, or "" */
  const helperName = v => clip(v, 60).replace(/\s+/g, " ");

  /**
   * The declaration a witness reads and signs on the phone, as plain text: the same text is fingerprinted there and
   * checked in SuperSuit. cfg is the link's settings; answers are { q, a }; one numbered paragraph per answer, as
   * written. signer is the name they type; signedOn an ISO day; place "City, State".
   */
  function witnessDeclaration(cfg, answers, { signer = "", signedOn = "", place = "" } = {}) {
    const c = cfg || {};
    const name = clip(signer, 120) || clip(c.name, 120) || "[name]";
    const paras = [clip(c.first, 400) || "I am over eighteen years old. I have personal knowledge of the facts in this declaration, and if called as a witness I could and would testify to them."]
      .concat((answers || []).map(x => clip(x && x.a, 8000).replace(/\s*\n\s*/g, " ")).filter(Boolean));
    return [
      `DECLARATION OF ${name.toUpperCase()}`, "",
      `I, ${name}, declare as follows:`, "",
      ...paras.flatMap((p, i) => [`${i + 1}. ${p}`, ""]),
      clip(c.sworn, 600) || "I declare under penalty of perjury that the foregoing is true and correct.", "",
      `Signed on ${clip(signedOn, 10) || "[date]"} at ${clip(place, 200) || "[place]"}.`, "",
      name
    ].join("\n");
  }

  /** A Mail item as one line: "Came: Requests for production from Acme Corp, certified mail, Mar 3 (tracking 9407…)" */
  function mailLine(item) {
    const m = (item && item.meta) || {};
    const kind = (MAIL_KINDS.find(k => k[0] === m.paperKind) || [, "A paper"])[1];
    const how = (MAIL_METHODS.find(k => k[0] === m.method) || [, ""])[1];
    const who = m.party ? (m.direction === "by-us" ? ` to ${m.party}` : ` from ${m.party}`) : "";
    return `${m.direction === "by-us" ? "Sent" : "Came"}: ${(item && item.title) || kind}${who}${how ? `, ${how.toLowerCase()}` : ""}${m.on ? `, ${m.on}` : ""}${m.tracking ? ` (tracking ${m.tracking})` : ""}`;
  }
  /** "$1,234.56", "12.5", "12,50" -> cents (123456, 1250, 1250), or 0 when it isn't an amount */
  function receiptCents(text) {
    let t = String(text == null ? "" : text).replace(/[^\d.,]/g, "");
    if (!t) return 0;
    // A comma followed by exactly two digits at the end is a decimal comma ("12,50")
    if (/,\d{2}$/.test(t) && !/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
    else t = t.replace(/,/g, "");
    const n = Number(t);
    return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.round(n * 100) : 0;
  }
  /** A Receipts item as one line: "Paid $42.10 to Tractor Supply, 2026-03-03: fence posts" */
  function receiptLine(item) {
    const m = (item && item.meta) || {};
    const c = receiptCents(m.amount);
    const money = c ? `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "(amount to read off the photo)";
    const got = m.direction === "in";
    return `${got ? "Got" : "Paid"} ${money}${m.vendor ? `${got ? " from" : " to"} ${m.vendor}` : ""}${m.on ? `, ${m.on}` : ""}${item && item.title && !/^(Receipt|Money in)$/.test(item.title) ? `: ${item.title}` : ""}`;
  }
  /** A Mileage item as one line: "42 miles in the Ford F-150, 2026-03-03, home to the vet clinic: vet visit (for work)" */
  function tripLine(item) {
    const m = (item && item.meta) || {};
    const n = v => { const x = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(x) && x > 0 ? x : 0; };
    const miles = m.start !== undefined && m.end !== undefined && m.start !== "" && m.end !== "" ? Math.round((n(m.end) - n(m.start)) * 10) / 10 : n(m.miles);
    const route = m.from || m.to ? `${m.from || "?"} to ${m.to || "?"}` : "";
    return `${miles > 0 ? `${miles} mile${miles === 1 ? "" : "s"}` : "Miles not given"}${m.vehicle ? ` in the ${m.vehicle}` : ""}${m.on ? `, ${m.on}` : ""}${route ? `, ${route}` : ""}${item && item.title && item.title !== "Trip" ? `: ${item.title}` : ""}${m.business === "yes" ? " (for work)" : ""}`;
  }
  /** A Recovery diary item in one line, for the inbox: "Dec 3: pain 6/10, slept 5 h, missed work. Couldn't lift ..." */
  function diaryLine(item) {
    const m = (item && item.meta) || {};
    const pain = m.pain !== undefined && m.pain !== "" && Number.isFinite(Number(m.pain)) ? `pain ${Number(m.pain)}/10` : "";
    const sleep = m.sleep !== undefined && m.sleep !== "" && Number.isFinite(Number(m.sleep)) ? `slept ${Number(m.sleep)} h` : "";
    const head = [pain, sleep, m.missed === "yes" ? "missed work or school" : ""].filter(Boolean).join(", ");
    const rest = [m.couldnt ? `Couldn't: ${m.couldnt}` : "", m.help ? `Help: ${m.help}` : "", m.care ? `Care: ${m.care}` : ""].filter(Boolean).join(" ");
    return `${m.on || "No day"}${head ? `: ${head}` : ""}${rest ? `. ${rest}` : ""}`.slice(0, 600);
  }
  // Move-in / move-out walkthrough (#1174): the rooms it starts with and what each is checked for; walkthrough.js and
  // the phone app both use these
  const WALK = (() => {
    const KINDS = { "move-in": "Move-in", "move-out": "Move-out" };
    const STATUS = { ok: "OK", dirty: "Dirty", damaged: "Damaged", missing: "Missing or not working" };
    const COMMON = ["Walls", "Floors", "Ceiling", "Doors", "Windows and screens", "Lights and outlets"];
    const ROOMS = {
      "Kitchen": [...COMMON, "Counters", "Cabinets", "Sink", "Stove and oven", "Refrigerator", "Dishwasher"],
      "Living room": COMMON.slice(),
      "Bedroom": [...COMMON, "Closet"],
      "Bathroom": [...COMMON, "Toilet", "Tub or shower", "Sink and vanity", "Mirror"],
      "Outside and entry": ["Front door and locks", "Porch, steps or balcony", "Yard", "Garage or parking"]
    };
    const low = s => String(s == null ? "" : s).trim().toLowerCase();
    const itemsFor = room => (ROOMS[room] || ROOMS[Object.keys(ROOMS).find(k => low(room).startsWith(low(k)))] || COMMON).slice();
    return { KINDS, STATUS, COMMON, ROOMS, itemsFor };
  })();
  /** A walkthrough room from the phone in one line, for the inbox: "Kitchen (move-in, 2026-06-01): 12 checked, 2 not OK, 3 photos" */
  function roomLine(item) {
    const m = (item && item.meta) || {};
    let items = [];
    try { items = JSON.parse((item && item.text) || "[]"); } catch { items = []; }
    if (!Array.isArray(items)) items = [];
    const checked = items.filter(x => x && WALK.STATUS[x.status]).length, bad = items.filter(x => x && WALK.STATUS[x.status] && x.status !== "ok");
    const photos = items.reduce((n, x) => n + (Array.isArray(x && x.photos) ? x.photos.length : 0), 0);
    return `${m.room || "A room"} (${(WALK.KINDS[m.walkKind] || "walkthrough").toLowerCase()}, ${m.on || "no day"}${m.address ? `, ${m.address}` : ""}): ${checked} checked, ${bad.length} not OK${bad.length ? ` (${bad.slice(0, 6).map(x => `${x.name} ${String(WALK.STATUS[x.status]).toLowerCase()}`).join("; ")})` : ""}, ${photos} photo${photos === 1 ? "" : "s"}`.slice(0, 600);
  }
  // Work hours (#1175): the punches and the hours they add up to. Shared, so the phone shows the same totals the
  // workspace does. A punch is { at: "YYYY-MM-DDTHH:MM" (the phone's local time), punch: in|break|back|out }
  const CLOCK = (() => {
    const PUNCHES = { in: "Clock in", break: "Break", back: "Back from break", out: "Clock out" };
    const ORDER = ["out", "in", "break", "back"];   // at the same minute: one shift ends before the next starts
    const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    const mins = (a, b) => Math.max(0, Math.round((Date.UTC(...parts(b)) - Date.UTC(...parts(a))) / 60000));
    function parts(at) { const [d, t] = String(at).split("T"); const [y, m, dd] = d.split("-").map(Number); const [h, mi] = t.split(":").map(Number); return [y, m - 1, dd, h, mi]; }
    /** Shifts from punches: worked and break minutes, attributed to the day the shift started. A shift with no clock-out
     *  is open (counted up to now when now is given, else to its last punch); punches out of order are listed as problems */
    function shifts(punches, { now = "" } = {}) {
      const list = (Array.isArray(punches) ? punches : []).filter(p => p && AT.test(p.at) && PUNCHES[p.punch]).slice().sort((a, b) => a.at.localeCompare(b.at) || ORDER.indexOf(a.punch) - ORDER.indexOf(b.punch));
      const out = [], problems = [];
      let cur = null;
      const close = (end, open) => { cur.end = end; cur.open = open; cur.minutes = Math.round(cur.minutes); out.push(cur); cur = null; };
      for (const p of list) {
        if (p.punch === "in") {
          if (cur) { problems.push({ at: cur.start, text: `The shift that started ${cur.start.replace("T", " ")} has no clock-out.` }); cur.noOut = true; close(cur.last, false); }
          cur = { day: p.at.slice(0, 10), start: p.at, minutes: 0, breakMinutes: 0, segStart: p.at, onBreak: false, last: p.at, punches: [p] };
        } else if (!cur) {
          problems.push({ at: p.at, text: `${PUNCHES[p.punch]} at ${p.at.replace("T", " ")} with no clock-in before it.` });
        } else if (p.punch === "break") {
          cur.punches.push(p); cur.last = p.at;
          if (cur.onBreak) { problems.push({ at: p.at, text: `Two breaks in a row at ${p.at.replace("T", " ")}.` }); continue; }
          cur.minutes += mins(cur.segStart, p.at); cur.onBreak = true; cur.breakStart = p.at;
        } else if (p.punch === "back") {
          cur.punches.push(p); cur.last = p.at;
          if (!cur.onBreak) { problems.push({ at: p.at, text: `Back from break at ${p.at.replace("T", " ")} with no break before it.` }); continue; }
          cur.breakMinutes += mins(cur.breakStart, p.at); cur.onBreak = false; cur.segStart = p.at;
        } else {
          cur.punches.push(p); cur.last = p.at;
          if (cur.onBreak) cur.breakMinutes += mins(cur.breakStart, p.at); else cur.minutes += mins(cur.segStart, p.at);
          cur.onBreak = false;
          close(p.at, false);
        }
      }
      if (cur) {
        const upTo = now && AT.test(now) && now > cur.last ? now : cur.last;
        if (cur.onBreak) cur.breakMinutes += mins(cur.breakStart, upTo); else cur.minutes += mins(cur.segStart, upTo);
        close("", true);
      }
      for (const sh of out) {
        delete sh.segStart; delete sh.breakStart; delete sh.last;
        if (sh.minutes + sh.breakMinutes > 24 * 60) problems.push({ at: sh.start, text: `The shift that started ${sh.start.replace("T", " ")} runs over 24 hours; check for a missed clock-out.` });
      }
      return { shifts: out, problems };
    }
    /** The day the week containing day starts on (weekStart 0 = Sunday … 6 = Saturday) */
    function weekOf(day, weekStart = 0) {
      const [y, m, d] = String(day).split("-").map(Number);
      const t = new Date(Date.UTC(y, m - 1, d));
      t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() - (Number(weekStart) || 0) + 7) % 7));
      return t.toISOString().slice(0, 10);
    }
    const hours = minutes => Math.round((Number(minutes) || 0) / 60 * 100) / 100;
    /** Where the person is now: "out", "in" or "break" */
    function status(punches) {
      const { shifts: list } = shifts(punches);
      const last = list[list.length - 1];
      return last && last.open ? (last.punches[last.punches.length - 1].punch === "break" ? "break" : "in") : "out";
    }
    /** Today's and this week's hours, for the phone */
    function summary(punches, { now, weekStart = 0 } = {}) {
      const day = String(now).slice(0, 10), wk = weekOf(day, weekStart);
      const { shifts: list } = shifts(punches, { now });
      const sum = f => hours(list.filter(f).reduce((n, x) => n + x.minutes, 0));
      return { today: sum(x => x.day === day), week: sum(x => x.day >= wk && x.day <= day), status: status(punches) };
    }
    return { PUNCHES, AT, shifts, weekOf, hours, status, summary };
  })();
  /** A Work hours punch in one line, for the inbox */
  function punchLine(item) {
    const m = (item && item.meta) || {};
    return `${CLOCK.PUNCHES[m.punch] || "Punch"} ${String(m.at || "").replace("T", " at ")}${m.job ? ` (${m.job})` : ""}`.slice(0, 600);
  }
  const REPAIR = { HOW: { text: "Text message", email: "Email", portal: "Online portal", letter: "Letter", phone: "Phone", person: "In person" },
    VISIT: { still: "Still broken", partly: "Partly fixed", fixed: "Fixed" }, SEVERITY: { urgent: "Urgent", serious: "Serious", minor: "Minor" } };
  /** A Repairs item in one line, for the inbox */
  function repairLine(item) {
    const m = (item && item.meta) || {};
    const what = `${m.room ? `${m.room}: ` : ""}${m.what || "a problem"}`;
    const line = m.entry === "report" ? `Reported ${what} on ${m.on || "?"} (${String(REPAIR.HOW[m.how] || "how not given").toLowerCase()})`
      : m.entry === "visit" ? `${m.on || "?"}: ${what} ${String(REPAIR.VISIT[m.result] || "checked").toLowerCase()}`
      : `New problem: ${what}${REPAIR.SEVERITY[m.severity] ? ` (${REPAIR.SEVERITY[m.severity].toLowerCase()})` : ""}${m.startedOn ? `, since ${m.startedOn}` : ""}`;
    return line.slice(0, 600);
  }
  const FARM = { ENTRIES: { spray: "Spray", plant: "Plant", fertilize: "Fertilize", harvest: "Harvest", treat: "Animal treatment", damage: "Damage", other: "Other" },
    WORK: { spray: "applied", plant: "planted", fertilize: "fertilized", harvest: "harvested", damage: "damage", other: "note" } };
  /** A Farm log item in one line, for the inbox */
  function farmLine(item) {
    const m = (item && item.meta) || {};
    const kind = FARM.ENTRIES[m.entry] || "Entry";
    const where = m.entry === "treat" ? (m.group ? `all ${m.group}` : m.tags ? `animals ${m.tags}` : "animals") : m.field || "a field";
    const bits = [m.crop, m.product, m.amount && `total ${m.amount}`, m.rate && `rate ${m.rate}`, m.yieldText && `yield ${m.yieldText}`, m.dose && `dose ${m.dose}`,
      m.meatDays && `meat withdrawal ${m.meatDays} days`, m.milkDays && `milk withdrawal ${m.milkDays} days`].filter(Boolean);
    return `${m.on || "?"}${m.time ? ` ${m.time}` : ""}: ${kind}, ${where}${bits.length ? ` (${bits.join(", ")})` : ""}`.slice(0, 600);
  }
  /** A Home inventory item in one line, for the inbox */
  function inventoryLine(item) {
    const m = (item && item.meta) || {};
    const price = receiptCents(m.price), qty = Math.max(1, Math.round(Number(m.qty) || 1));
    const bits = [`${m.room || "No room"}: ${qty > 1 ? `${qty} × ` : ""}${m.what || "an item"}`, [m.brand, m.model].filter(Boolean).join(" "), m.serial ? `serial ${m.serial}` : "",
      m.boughtOn ? `bought ${m.boughtOn}` : "", price ? `$${(price / 100).toFixed(2)}${qty > 1 ? " each" : ""}` : ""].filter(Boolean);
    return bits.join(", ").slice(0, 600);
  }
  /** A Call notes item in one line, for the inbox */
  function callLine(item) {
    const m = (item && item.meta) || {};
    const who = m.with || m.phone || "someone";
    return `${m.on || "No day"}${m.time ? ` ${m.time}` : ""}: ${m.direction === "me" ? `I called ${who}` : `${who} called me`}${Number(m.minutes) > 0 ? `, about ${Number(m.minutes)} min` : ""}${m.promised ? `. Promised: ${m.promised}${m.promisedBy ? ` by ${m.promisedBy}` : ""}` : ""}`.slice(0, 600);
  }
  const EXCHANGE_OUTCOMES = { happened: "On time", late: "Late", missed: "No-show", changed: "Changed by agreement" };
  /** An Exchange log item in one line, for the inbox */
  function exchangeLine(item, names = {}) {
    const m = (item && item.meta) || {};
    const whose = m.who === "us" ? "My time" : `${names.them ? `${names.them}'s` : "The other parent's"} time`;
    const what = EXCHANGE_OUTCOMES[m.outcome] || "Logged";
    const late = m.outcome === "late" && Number(m.minutesLate) > 0 ? ` (${Number(m.minutesLate)} min)` : "";
    return `${m.on || "No day"}${m.time ? ` ${m.time}` : ""}: ${whose}, ${what.toLowerCase()}${late}${m.handoff ? `. Hand-off: ${m.handoff}` : ""}`.slice(0, 600);
  }
  // Testify has its own phone link (older than this base); the shelf lists it so every phone app is in one place.
  const OTHERS = [
    { id: "testify", name: "Testify", icon: "✎", blurb: "Jot what happened, #tag it and attach photos; each note is time-stamped." },
    // Not an app: a link the phone's own calendar subscribes to (#1152)
    { id: "calendar", name: "Calendar", icon: "◷", blurb: "The case's deadlines and court dates in your phone's own calendar, kept current, with reminders.", button: "Set up the calendar link" }
  ];

  const LIMITS = { title: 200, text: 20000, at: 25, name: 120, fileBytes: 40 * 1024 * 1024, inboxBytes: 400 * 1024 * 1024, items: 1000, linksPerApp: 10, packetFileBytes: 8 * 1024 * 1024, packetBytes: 300 * 1024 * 1024 };

  const find = id => APPS.find(a => a.id === String(id || "")) || null;
  const validToken = t => /^[0-9a-f]{40}$/.test(String(t || ""));
  const validCid = c => /^[\w-]{8,80}$/.test(String(c || ""));
  const clip = (s, n) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim().slice(0, n);

  /** A file name safe to keep: no folders or control characters */
  function fileName(raw, type, n) {
    let name = String(raw || "");
    try { name = decodeURIComponent(name); } catch { /* keep as sent */ }
    name = name.replace(/[\\/\x00-\x1f]/g, "_").trim().slice(0, LIMITS.name);
    return name || `Page ${n || 1}.${(String(type).split("/")[1] || "bin").replace("jpeg", "jpg")}`;
  }

  /** Whether this app may send a file of this type: { ok } or { error } */
  function checkFile(appId, type, size) {
    const app = find(appId);
    if (!app) return { error: "This app isn't part of SuperSuit." };
    const t = String(type || "").split(";")[0].trim().toLowerCase();
    if (!app.types.test(t)) return { error: `${app.name} can't send this kind of file.` };
    if (!size) return { error: "The file was empty." };
    if (size > LIMITS.fileBytes) return { error: "The file is too large (40 MB at most)." };
    return { ok: true, type: t };
  }

  /**
   * What a phone sent, checked and trimmed: { item } or { error }. item: { kind, title, text, at, meta, files, cid }.
   * at is the phone's own clock (local time as typed there); the server adds when it arrived.
   */
  function cleanItem(appId, body) {
    const app = find(appId);
    if (!app) return { error: "This app isn't part of SuperSuit." };
    const b = body && typeof body === "object" ? body : {};
    const kind = String(b.kind || app.kinds[0]);
    if (!app.kinds.includes(kind)) return { error: `${app.name} can't send that.` };
    const files = (Array.isArray(b.files) ? b.files : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (files.length > app.maxFiles) return { error: `At most ${app.maxFiles} files at once.` };
    const title = clip(b.title, LIMITS.title), text = clip(b.text, app.textMax || LIMITS.text);
    if (!files.length && !text && !title) return { error: "There's nothing to send." };
    const meta = {};
    const m = b.meta && typeof b.meta === "object" ? b.meta : {};
    for (const k of app.meta) if (m[k] != null) meta[k] = typeof m[k] === "number" ? m[k] : clip(m[k], 200);
    // Where the phone was, only if the person turned it on
    const lat = Number(m.lat), lon = Number(m.lon), acc = Number(m.acc);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      meta.lat = Math.round(lat * 1e6) / 1e6; meta.lon = Math.round(lon * 1e6) / 1e6;
      if (Number.isFinite(acc) && acc >= 0) meta.acc = Math.round(acc);
    }
    return { item: { kind, title, text, at: clip(b.at, LIMITS.at), meta, files: [...new Set(files)], cid: validCid(b.cid) ? String(b.cid) : "" } };
  }

  /**
   * The settings a phone's copy of an app keeps (set in SuperSuit, read by the phone): for Quick log, its buttons.
   * Returns a clean copy; anything else is dropped.
   */
  function cleanConfig(appId, cfg) {
    const c = cfg && typeof cfg === "object" ? cfg : {};
    if (appId === "farmlog") {
      const list = (v, n) => (Array.isArray(v) ? v : []).filter(x => x && typeof x === "object").slice(0, n);
      const id = v => (/^[a-z]{2,4}-[a-z0-9-]{3,40}$/.test(String(v || "")) ? String(v) : "");
      return { fields: list(c.fields, 80).filter(f => id(f.id) && clip(f.name, 120)).map(f => ({ id: id(f.id), name: clip(f.name, 120), acres: Number(f.acres) > 0 ? Math.round(Number(f.acres) * 100) / 100 : 0 })),
        animals: list(c.animals, 400).filter(x => id(x.id) && clip(x.tag, 40)).map(x => ({ id: id(x.id), tag: clip(x.tag, 40), species: clip(x.species, 40) })),
        products: list(c.products, 60).filter(p => clip(p.name, 120)).map(p => ({ name: clip(p.name, 120), epaReg: clip(p.epaReg, 40), use: p.use === "animal" ? "animal" : "field" })) };
    }
    if (appId === "stand") {
      return { name: clip(c.name, 80), prices: (Array.isArray(c.prices) ? c.prices : []).filter(p => p && clip(p.item, 60)).slice(0, 300)
        .map(p => ({ item: clip(p.item, 60), price: clip(p.price, 40), unit: clip(p.unit, 20), soldOut: !!p.soldOut })) };
    }
    if (appId === "inventory") {
      const rooms = [...new Set((Array.isArray(c.rooms) ? c.rooms : []).map(r => clip(r, 60)).filter(Boolean))].slice(0, 40);
      return { rooms, address: clip(c.address, 240) };
    }
    if (appId === "repairs") return { problems: (Array.isArray(c.problems) ? c.problems : []).filter(p => p && /^P\d+$/.test(String(p.id))).slice(0, 40).map(p => ({ id: String(p.id), what: clip(p.what, 200), room: clip(p.room, 80), ...(/^r-[a-z0-9]{4,24}$/.test(String(p.key || "")) ? { key: String(p.key) } : {}) })) };
    if (appId === "recorder") { const st = String(c.state || "").toUpperCase(); return { state: STATES[st] ? st : "" }; }
    if (appId === "witness") {
      const expires = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(c.expires || "")) ? String(c.expires) : "";
      return {
        personId: clip(c.personId, 80), name: clip(c.name, 120),
        questions: (Array.isArray(c.questions) ? c.questions : []).map(q => clip(typeof q === "string" ? q : q && q.q, 600)).filter(Boolean).slice(0, 80),
        first: clip(c.first, 400), sworn: clip(c.sworn, 600), notary: !!c.notary, expires
      };
    }
    if (appId === "court") return cleanPacket(c);
    if (appId === "check") return cleanCheckPacket(c);
    if (appId === "care") return { providers: [...new Set((Array.isArray(c.providers) ? c.providers : []).map(n => clip(n, 160)).filter(Boolean))].slice(0, 80) };
    if (appId === "answers") return cleanQuestions(c);
    if (appId === "card") return cleanCard(c);
    if (appId === "sweep") {
      const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
      return { from: day(c.from), to: day(c.to), people: [...new Set((Array.isArray(c.people) ? c.people : []).map(n => clip(n, 80)).filter(Boolean))].slice(0, 40) };
    }
    if (appId === "exchange") return { us: clip(c.us, 120), them: clip(c.them, 120) };
    if (appId === "mileage") {
      return { vehicles: (Array.isArray(c.vehicles) ? c.vehicles : []).map(v => ({ id: clip(v && v.id, 40), name: clip(v && v.name, 80) })).filter(v => v.id && v.name).slice(0, 20) };
    }
    if (appId !== "quicklog") return {};
    const seen = new Set();
    const buttons = (Array.isArray(c.buttons) ? c.buttons : []).map(b => clip(typeof b === "string" ? b : b && b.label, 60))
      .filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase())).slice(0, 12);
    return { buttons: buttons.length ? buttons : QUICKLOG_DEFAULT.slice() };
  }
  const QUICKLOG_DEFAULT = ["It happened again"];

  /**
   * Court day's packet (#1138), as the phone gets it: one hearing, everything plain text, the exhibits' pages as ids
   * of images kept on the server for this case (fetched once and kept on the phone). Empty until one is sent.
   */
  function cleanPacket(c) {
    const list = (v, n, len) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
    const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
    const link = /^https?:\/\/[^\s<>"']+$/i.test(String(c.link || "")) ? clip(c.link, 500) : "";
    if (!clip(c.key, 120)) return {};
    return {
      key: clip(c.key, 120), title: clip(c.title, 200), date: day(c.date), time: clip(c.time, 20), kind: ["motion", "conference", "trial"].includes(c.kind) ? c.kind : "motion",
      caseTitle: clip(c.caseTitle, 200), place: clip(c.place, 300), link, arrive: clip(c.arrive, 20), security: clip(c.security, 300),
      bring: list(c.bring, 40, 600), happens: list(c.happens, 12, 400), manners: list(c.manners, 10, 300), check: list(c.check, 12, 600),
      outline: (Array.isArray(c.outline) ? c.outline : []).map(o => ({ head: clip(o && o.head, 120), lines: list(o && o.lines, 80, 3000) })).filter(o => o.head && o.lines.length).slice(0, 20),
      objections: (Array.isArray(c.objections) ? c.objections : []).map(o => ({ label: clip(o && o.label, 80), rule: clip(o && o.rule, 60), when: clip(o && o.when, 300), say: clip(o && o.say, 200) })).filter(o => o.label).slice(0, 30),
      exhibits: (Array.isArray(c.exhibits) ? c.exhibits : []).map(e => ({
        label: clip(e && e.label, 40), title: clip(e && e.title, 200), text: clip(e && e.text, 4000),
        pages: (Array.isArray(e && e.pages) ? e.pages : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 60)
      })).filter(e => e.label).slice(0, 80),
      sentAt: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(c.sentAt || "")) ? String(c.sentAt) : ""
    };
  }
  /** To check's batch for the phone (#1229): each field with its page (a packet id) or the page's text near it */
  function cleanCheckPacket(c) {
    const TYPES = ["money", "date", "number", "text"];
    const items = (Array.isArray(c.items) ? c.items : []).filter(x => x && typeof x === "object").map(x => ({
      id: clip(x.id, 200), area: clip(x.area, 80), label: clip(x.label, 120), type: TYPES.includes(x.type) ? x.type : "text",
      shown: clip(x.shown, 300), quote: clip(x.quote, 300), cite: clip(x.cite, 80), text: clip(x.text, 1500),
      needles: (Array.isArray(x.needles) ? x.needles : []).map(n => clip(n, 120)).filter(Boolean).slice(0, 6),
      // the reading the other reader made, when the two disagree (#1243)
      ...(clip(x.alt, 300) && clip(x.alt, 300) !== clip(x.shown, 300) ? { alt: clip(x.alt, 300), altBy: x.altBy === "model" ? "model" : "text",
        altNeedles: (Array.isArray(x.altNeedles) ? x.altNeedles : []).map(n => clip(n, 120)).filter(Boolean).slice(0, 6) } : {}),
      page: Number.isInteger(Number(x.page)) && Number(x.page) > 0 ? Number(x.page) : 0
    })).filter(x => /^[a-z]+:[^:]+:.+$/.test(x.id) && x.label).slice(0, 60);
    if (!items.length) return {};
    return { key: clip(c.key, 60) || "batch", caseTitle: clip(c.caseTitle, 200), items,
      sentAt: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(c.sentAt || "")) ? String(c.sentAt) : "" };
  }
  /** A Care visits item as a line for the inbox: "2026-03-02, Valley PT (physical therapy): evaluation; next 2026-03-09" */
  function visitLine(item) {
    const m = (item && item.meta) || {};
    return `${m.on || "?"}, ${m.provider || "a provider"}${m.careKind && m.careKind !== "other" ? ` (${m.careKind})` : ""}${m.what ? `: ${m.what}` : ""}${m.nextOn ? `; next ${m.nextOn}${m.nextTime ? ` ${m.nextTime}` : ""}` : ""}${m.paid ? `; paid $${m.paid}` : ""}`.slice(0, 600);
  }
  /** Questions for you, as the Answers app gets them (#1234): open questions only, plain text */
  function cleanQuestions(c) {
    const questions = (Array.isArray(c && c.questions) ? c.questions : []).filter(q => q && /^Q\d{1,6}$/.test(String(q.id || ""))).map(q => ({
      id: String(q.id), text: clip(q.text, 500), about: clip(q.about, 160),
      choices: (Array.isArray(q.choices) ? q.choices : []).map(x => clip(x, 160)).filter(Boolean).slice(0, 8)
    })).filter(q => q.text).slice(0, 60);
    return { caseTitle: clip(c && c.caseTitle, 200), questions };
  }
  /** One answer from the Answers app as a line for the inbox */
  function answerLine(item) {
    const m = (item && item.meta) || {};
    return `${m.question || "A question"} ${clip(item && item.text, 300)}`.slice(0, 600);
  }
  /** One answer from the Check app as a line for the inbox */
  function checkLine(item) {
    const m = (item && item.meta) || {};
    return m.how === "fixed" ? `${m.label || "A field"}: fixed to ${m.value}${m.other ? " (the other reader's reading)" : ""}${m.shown ? ` (was ${m.shown})` : ""}${m.cite ? `, ${m.cite}` : ""}`
      : `${m.label || "A field"}: ${m.shown || ""} is right${m.cite ? `, ${m.cite}` : ""}`;
  }
  /** The Case card's settings (#1168), as the phone gets them: plain text, phone numbers and emails checked */
  function cleanCard(c) {
    const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
    const phone = v => { const s = clip(v, 40); return /^[+\d\s().x-]{7,}$/i.test(s) && (s.match(/\d/g) || []).length >= 7 ? s : ""; };
    const email = v => { const s = clip(v, 120); return /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(s) ? s : ""; };
    const who = l => (l && clip(l.name, 120) ? { name: clip(l.name, 120), firm: clip(l.firm, 120), phone: phone(l.phone), email: email(l.email), address: clip(l.address, 300) } : null);
    const out = {
      caseTitle: clip(c.caseTitle, 200), caseNumber: clip(c.caseNumber, 80), court: clip(c.court, 200), judge: clip(c.judge, 120),
      sides: (Array.isArray(c.sides) ? c.sides : []).map(s => ({ role: clip(s && s.role, 40), name: clip(s && s.name, 200), mine: !!(s && s.mine), phone: phone(s && s.phone), email: email(s && s.email), lawyer: who(s && s.lawyer) })).filter(s => s.name || s.lawyer).slice(0, 6),
      dates: (Array.isArray(c.dates) ? c.dates : []).map(d => ({ date: day(d && d.date), time: clip(d && d.time, 20), title: clip(d && d.title, 200), place: clip(d && d.place, 300) })).filter(d => d.date && d.title).slice(0, 10),
      people: (Array.isArray(c.people) ? c.people : []).map(p => ({ name: clip(p && p.name, 120), role: clip(p && p.role, 40), organization: clip(p && p.organization, 120), phone: phone(p && p.phone), email: email(p && p.email) })).filter(p => p.name).slice(0, 80),
      sentAt: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(c.sentAt || "")) ? String(c.sentAt) : ""
    };
    return out.caseTitle || out.sides.length ? out : {};
  }

  /** Every page image a packet names, for the phone to keep */
  const packetPages = p => [...new Set([...((p && p.exhibits) || []).flatMap(e => e.pages || []), ...((p && p.items) || []).map(x => x.page).filter(Boolean)])];

  // Recording other people: the states whose laws are generally read to need everyone's consent for some private
  // recordings, with the main limits; the rest generally allow a participant to record (one-party consent).
  // Information for the Recorder's notice, not a statement of the law for anyone's situation.
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "the District of Columbia",
    FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
    MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
    NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
    SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };
  const ALL_PARTY = { CA: "", FL: "", IL: "", MD: "", MA: "", MT: "", NH: "", PA: "", WA: "",
    CT: " for phone calls (in-person conversations follow a one-party rule)", NV: " for phone calls (courts have applied a one-party rule in person)",
    OR: " for in-person conversations (phone calls follow a one-party rule)", MI: " (courts have read it differently when the person recording takes part)",
    DE: " (its laws point both ways)" };

  /** What the Recorder shows before first use for the case's state (two-letter code), as plain information */
  function recordingNotice(state) {
    const st = String(state || "").toUpperCase(), name = STATES[st];
    const general = "Laws on recording other people differ by state, and also by place (a home, a bathroom), by whether it's audio or video, and under federal law. " +
      "This is general information, not advice about your situation: check the current law where you are before you record someone.";
    if (!name) return { state: "", rule: "", text: general };
    const rule = st in ALL_PARTY
      ? `In ${name}, the law is generally read to need the consent of everyone in a private conversation to record it${ALL_PARTY[st]}.`
      : `In ${name}, the law generally lets a person who is part of a conversation record it (one-party consent).`;
    return { state: st, rule, text: `${rule} ${general}` };
  }

  // SHA-256 in plain JavaScript: the phone page fingerprints a recording where the browser's own crypto isn't
  // available (it needs https). Checked against Node's crypto in the tests.
  const K256 = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
    0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  /** Hex SHA-256 of bytes (Uint8Array or ArrayBuffer) */
  function sha256Hex(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const n = bytes.length, total = Math.ceil((n + 9) / 64) * 64;
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64), tail = new Uint8Array(total - Math.floor(n / 64) * 64);
    tail.set(bytes.subarray(Math.floor(n / 64) * 64));
    tail[n % 64] = 0x80;
    const bits = n * 8, view = new DataView(tail.buffer);
    view.setUint32(tail.length - 8, Math.floor(bits / 0x100000000)); view.setUint32(tail.length - 4, bits >>> 0);
    const block = (buf, off) => {
      for (let i = 0; i < 16; i++) w[i] = (buf[off + i * 4] << 24) | (buf[off + i * 4 + 1] << 16) | (buf[off + i * 4 + 2] << 8) | buf[off + i * 4 + 3];
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        w[i] = (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 16] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) + w[i - 7];
      }
      let [A, B, C, D, E, F, G, H] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (H + (((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7))) + ((E & F) ^ (~E & G)) + K256[i] + w[i]) >>> 0;
        const t2 = ((((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10))) + ((A & B) ^ (A & C) ^ (B & C))) >>> 0;
        H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
      }
      h[0] += A; h[1] += B; h[2] += C; h[3] += D; h[4] += E; h[5] += F; h[6] += G; h[7] += H;
    };
    const full = Math.floor(n / 64);
    for (let b = 0; b < full; b++) block(bytes, b * 64);
    for (let off = 0; off < tail.length; off += 64) block(tail, off);
    return Array.from(h, x => x.toString(16).padStart(8, "0")).join("");
  }

  /** Today's date on this device's clock, YYYY-MM-DD (the phone pages can't load the workspace's date helpers) */
  const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  /** One line of a Quick log tap as it reads in the incident journal */
  // What a person wrote on the phone, whichever app they wrote it in, is also a Testify note (#1428). These are
  // the apps whose words are the person's own account; a witness's words and a receipt's label are not.
  const NOTE_KINDS = { diary: "Recovery diary", exchange: "Exchange log", call: "Call notes", note: "Court day", repair: "Repairs", punch: "Work hours", farm: "Farm log", room: "Walkthrough", mail: "Mail and service" };
  /** The Testify note for what was written in a phone app: "Call notes: <their words>", or "" when nothing was written */
  function testifyText(item) {
    const label = NOTE_KINDS[item && item.kind];
    const words = clip(item && item.text, LIMITS.text);
    return label && words ? `${label}: ${words}` : "";
  }

  function logLine(item) {
    const what = clip(item && item.title, LIMITS.title) || "Logged";
    const note = clip(item && item.text, LIMITS.text);
    return note ? `${what}: ${note}` : what;
  }

  const scope = (appId, token) => `/a/${appId}/${token}/`;

  /** The home-screen manifest for one app on one phone */
  function manifest(appId, token) {
    const app = find(appId);
    const start = scope(appId, token);
    return {
      name: `${app.name} (SuperSuit)`, short_name: app.name, start_url: start, scope: start, display: "standalone",
      background_color: "#f4f3ef", theme_color: "#1f3a5f",
      icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
      // An app that takes shares shows in the phone's Share sheet once installed (Android; iPhone has no web share target)
      ...(app.share ? { share_target: { action: `${start}share`, method: "POST", enctype: "multipart/form-data",
        params: { title: "title", text: "text", url: "url", files: [{ name: "files", accept: ["image/*", "application/pdf", "video/*", "audio/*", "text/plain"] }] } } } : {})
    };
  }

  /**
   * What another app shared, sorted out: { title, text, url }. Many apps put the link inside the text
   * ("Look at this https://…"), and some send the page's title as the text; the first web address found is the link.
   */
  function sharedParts({ title = "", text = "", url = "" } = {}) {
    title = clip(title, LIMITS.title); text = clip(text, LIMITS.text); url = clip(url, 2000);
    const found = /\bhttps?:\/\/[^\s<>"]+/i;
    if (!url) { const m = text.match(found); if (m) { url = m[0].replace(/[).,;!?]+$/, ""); text = text.replace(m[0], "").trim(); } }
    if (url && !/^https?:\/\//i.test(url)) url = "";
    if (text === title) text = "";
    return { title, text, url };
  }

  /** The files the app's service worker keeps so it opens with no signal (besides the page itself) */
  const extras = appId => { const a = APPS.find(x => x.id === appId); return (a && a.extra) || []; };
  const offlineFiles = appId => ["/companion/companion-apps.js", "/companion/companion-phone.js", ...extras(appId).map(f => `/companion/${f}`), `/companion/companion-${appId}.js`, "/styles/variables.css", "/styles/phone-upload.css", "/styles/companion-phone.css", "/icons/icon-192.png"];

  /** The scripts the server may hand out under /companion/ */
  const scripts = () => ["companion-apps.js", "companion-phone.js", "companion-sw.js", "companion-hub.js", ...APPS.map(a => `companion-${a.id}.js`), ...[...new Set(APPS.flatMap(a => a.extra || []))]];

  // ---- One link for all the apps (#1162) ----
  // A phone's "Phone apps" home: one QR code, one icon, a menu of the apps the person turned on. Each app on it is an
  // ordinary link of its own (made and turned off with the home), so each keeps its own queue and works offline.
  // A helper's or a witness's link is never on a home.
  const HUB = { id: "hub", name: "Phone apps", icon: "▦", blurb: "Your SuperSuit apps in one place. Tap one to open it; each works with no signal and sends when it can." };
  /** The apps a home can hold */
  const hubApps = () => APPS.filter(a => !a.perLink).map(a => a.id);
  /** A home's settings: { apps: [{ app, token, name, icon }] }, in the shelf's order, one link per app */
  function cleanHub(c) {
    const allowed = hubApps(), seen = new Set();
    const apps = (Array.isArray(c && c.apps) ? c.apps : []).filter(x => x && allowed.includes(x.app) && validToken(x.token) && !seen.has(x.app) && seen.add(x.app))
      .sort((a, b) => allowed.indexOf(a.app) - allowed.indexOf(b.app))
      .map(x => { const a = find(x.app); return { app: a.id, token: String(x.token), name: a.name, icon: a.icon }; });
    return { apps };
  }
  /** The home's manifest: its scope covers every app's address, so opening one stays inside the installed app */
  function hubManifest(token) {
    const start = scope("hub", token);
    return {
      name: "Phone apps (SuperSuit)", short_name: "SuperSuit", start_url: start, scope: "/a/", display: "standalone",
      background_color: "#f4f3ef", theme_color: "#1f3a5f",
      icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }]
    };
  }

  const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /** companion.html with the app filled in */
  function page(template, appId) {
    const app = find(appId);
    return String(template).replace(/\{\{APP\}\}/g, app.id).replace(/\{\{NAME\}\}/g, escHtml(app.name)).replace(/\{\{BLURB\}\}/g, escHtml(app.blurb))
      .replace(/\{\{EXTRA\}\}/g, (app.extra || []).map(f => `<script src="/companion/${f}"></script>`).join("\n  "));
  }

  /** How many items wait, by app: { total, byApp: { scanner: 2 } } */
  function counts(items) {
    const byApp = {};
    for (const it of items || []) byApp[it.app] = (byApp[it.app] || 0) + 1;
    return { total: (items || []).length, byApp };
  }

  /** A line saying where an item came from, for the record kept with what's accepted */
  function provenance(item, appName) {
    const bits = [`Sent from the ${appName || item.app} app on a phone`];
    if (item.at) bits.push(`saved there ${String(item.at).replace("T", " ")}`);
    if (item.receivedAt) bits.push(`received ${String(item.receivedAt).replace("T", " ").slice(0, 19)} UTC`);
    if (item.meta && item.meta.lat != null) bits.push(`at ${item.meta.lat}, ${item.meta.lon}${item.meta.acc != null ? ` (within ${item.meta.acc} m)` : ""}`);
    return `${bits.join(", ")}.`;
  }

  /**
   * When a JPEG was taken, from its EXIF DateTimeOriginal (or DateTime): "YYYY-MM-DDTHH:MM:SS" (the camera's local
   * time) or "". Reads only the start of the file, so the phone can date hundreds of photos quickly.
   */
  function exifDate(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return "";
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return "";
      const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) return tiffDate(b, i + 10, Math.min(b.length, i + 2 + len));
      if (marker === 0xda || len < 2) return "";
      i += 2 + len;
    }
    return "";
  }
  function tiffDate(b, start, end) {
    if (start + 8 > end) return "";
    const le = b[start] === 0x49;
    const u16 = o => (o + 2 <= end ? (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]) : -1);
    const u32 = o => (o + 4 <= end ? (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216 : b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) : -1);
    const text = (o, n) => { let t = ""; for (let k = 0; k < n && o + k < end && b[o + k]; k++) t += String.fromCharCode(b[o + k]); return t; };
    const found = {};
    const walk = (ifd, depth) => {
      const at = start + ifd, n = u16(at);
      if (n < 0 || n > 500 || depth > 2) return;
      for (let k = 0; k < n; k++) {
        const e = at + 2 + k * 12, tag = u16(e), type = u16(e + 2), count = u32(e + 4), val = u32(e + 8);
        if (tag === 0x8769 && val > 0) walk(val, depth + 1);
        else if ((tag === 0x9003 || tag === 0x0132) && type === 2 && count >= 19) found[tag] = text(start + val, 19);
      }
    };
    walk(u32(start + 4), 0);
    const raw = found[0x9003] || found[0x0132] || "";
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(raw);
    return m && m[1] !== "0000" ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : "";
  }

  /** Phone sweep: the files whose day falls in the case's dates (both empty: all). files: [{ at }] */
  function sweepPick(files, { from = "", to = "", all = false } = {}) {
    return (files || []).filter(f => { const d = String((f && f.at) || "").slice(0, 10); return all || !d || ((!from || d >= from) && (!to || d <= to)); });
  }
  /** A texts export's type as the server accepts it, from its name when the phone gives none */
  function sweepType(name, type) {
    const t = String(type || "").toLowerCase();
    if (t && t !== "application/octet-stream") return t;
    const ext = (/\.([a-z0-9]+)$/i.exec(String(name || "")) || [])[1] || "";
    return { xml: "text/xml", txt: "text/plain", csv: "text/csv", json: "application/json", heic: "image/heic", heif: "image/heif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", mov: "video/quicktime", mp4: "video/mp4" }[ext.toLowerCase()] || t;
  }

  return { testifyText, NOTE_KINDS, exifDate, sweepPick, sweepType, SWEEP_BATCH, APPS, OTHERS, LIMITS, SCAN_KINDS, QUICKLOG_DEFAULT, STATES, sharedParts, cleanConfig, logLine, localDay, recordingNotice, sha256Hex, MAIL_KINDS, MAIL_METHODS, mailLine, receiptCents, receiptLine, tripLine, diaryLine, EXCHANGE_OUTCOMES, exchangeLine, WALK, roomLine, CLOCK, punchLine, callLine, REPAIR, repairLine, FARM, farmLine, witnessDeclaration, helperName, cleanPacket, cleanCheckPacket, checkLine, visitLine, cleanQuestions, answerLine, cleanCard, packetPages, find, validToken, validCid, HUB, hubApps, cleanHub, hubManifest, fileName, checkFile, cleanItem, scope, manifest, offlineFiles, scripts, page, counts, provenance, inventoryLine };
});
