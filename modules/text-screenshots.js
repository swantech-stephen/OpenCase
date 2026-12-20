// Text message screenshots (#1187). Reads screenshots of a text thread into messages (which side sent each, the date
// and time shown, the text), keeps them for the person to check against the screenshot and confirm, joins overlapping
// screenshots without repeating messages, points out where two screenshots don't overlap (messages may be missing),
// and lays a confirmed thread out as numbered messages, each citing the screenshot it came from. It copies what the
// screenshots show; it doesn't say what they mean. Kept as:
//
//   caseData.textShots = { threads: [{ id: "T1", contact, me, shots: [{ exhibitUid, date, status: "read"|"confirmed",
//                          readBy: "model"|"text"|"person", messages: [{ side: "me"|"them"|"?", date, time, text }] }],
//                          exhibitUid }] }       date YYYY-MM-DD, time HH:MM (24-hour), both "" when not shown
//
// Pure logic with no DOM code, shared by the browser (window.TextShots) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TextShots = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/, HM = /^\d{2}:\d{2}$/;
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const pad = n => String(n).padStart(2, "0");
  const SIDES = ["me", "them", "?"];

  /** "9:15 PM", "21:15", "9.15pm" -> "21:15", or "" */
  function hm(v) {
    const m = /^(\d{1,2})[:.](\d{2})\s*([ap])?\.?\s*m?\.?$/i.exec(str(v));
    if (!m) return "";
    let h = Number(m[1]);
    const ap = (m[3] || "").toLowerCase();
    if (ap === "p" && h < 12) h += 12;
    if (ap === "a" && h === 12) h = 0;
    return h < 24 && Number(m[2]) < 60 ? `${pad(h)}:${m[2]}` : "";
  }
  const validIso = d => ISO.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
  /** A date as a phone shows it ("3/2/26", "Mar 2, 2026", "Monday, March 2", "2026-03-02") -> ISO, the year from
   *  `year` when it isn't shown; "" when it can't be told */
  function day(v, { year = 0 } = {}) {
    const t = str(v).replace(/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,?\s*/i, "");
    let m, y, mo, d;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) [y, mo, d] = [m[1], m[2], m[3]].map(Number);
    else if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(t))) { mo = Number(m[1]); d = Number(m[2]); y = m[3] ? Number(m[3]) : year; if (y && y < 100) y += 2000; }
    else if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/i.exec(t))) { mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = Number(m[2]); y = m[3] ? Number(m[3]) : year; }
    else return "";
    const out = y && mo >= 1 && mo <= 12 ? `${y}-${pad(mo)}-${pad(d)}` : "";
    return validIso(out) ? out : "";
  }

  /** A date header line in a thread ("Today 9:15 PM", "Mon, Mar 2 at 9:15 PM", "3/2/26, 9:15 PM") -> { date, time }
   *  or null; "Today"/"Yesterday"/weekday names need `shotDate` (when the screenshot was taken) to be placed */
  function header(line, { year = 0, shotDate = "" } = {}) {
    const t = str(line);
    if (t.length > 40) return null;
    const timeM = /(\d{1,2}[:.]\d{2}\s*(?:[ap]\.?\s*m\.?)?)\s*$/i.exec(t);
    const time = timeM ? hm(timeM[1]) : "";
    const rest = (timeM ? t.slice(0, timeM.index) : t).replace(/[,\s]*(?:at)?[,\s]*$/i, "").trim();
    const shift = n => { const x = new Date(`${shotDate}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    if (/^today$/i.test(rest)) return time ? { date: validIso(shotDate) ? shotDate : "", time } : null;
    if (/^yesterday$/i.test(rest)) return { date: validIso(shotDate) ? shift(-1) : "", time };
    const wd = DAYS.indexOf(rest.toLowerCase().slice(0, 3));
    if (wd >= 0 && /^[a-z]+$/i.test(rest)) {
      if (!validIso(shotDate)) return { date: "", time };
      const back = (new Date(`${shotDate}T12:00:00Z`).getUTCDay() - wd + 7) % 7 || 7;
      return { date: shift(-back), time };
    }
    if (!rest) return null;
    const date = day(rest, { year: year || (validIso(shotDate) ? Number(shotDate.slice(0, 4)) : 0) });
    return date ? { date, time } : null;
  }

  // Status-bar and app chrome lines that aren't messages
  const CHROME = /^(?:\d{1,2}:\d{2}(?:\s*[ap]m)?|imessage|text message|sms|mms|rcs message|delivered|read(?: \d.*)?|sent|seen|typing…?|message|text message • sms|chat|details|info|\W{1,3}|[0-9]{1,3}%|lte|5g|4g|wi-?fi)$/i;

  /** Messages from a screenshot's OCR text: date headers set the date, lines become messages whose side the person
   *  sets (OCR loses which bubble a line was in). Lines that continue a message are joined to it. */
  function readText(text, { shotDate = "", year = 0 } = {}) {
    const lines = str(text).replace(/\r/g, "").split("\n").map(s => s.trim());
    const out = [];
    let cur = { date: "", time: "" }, open = null;
    for (const line of lines) {
      if (!line) { open = null; continue; }
      const h = header(line, { shotDate, year });
      if (h) { cur = { date: h.date || cur.date, time: h.time }; open = null; continue; }
      if (CHROME.test(line)) { open = null; continue; }
      if (open && !/[.!?…"”)]$/.test(open.text) && /^[a-z]/.test(line)) { open.text += ` ${line}`; continue; }
      open = { side: "?", date: cur.date, time: cur.time, text: line };
      out.push(open);
    }
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: { name: "text_screenshot", strict: false, schema: { type: "object", properties: {
      contact: { type: "string", description: "The name or number at the top of the thread, if shown" },
      messages: { type: "array", items: { type: "object", properties: {
        side: { type: "string", enum: ["me", "them"], description: "me: right-side bubble (sent by the phone's owner); them: left-side bubble" },
        date: { type: "string", description: "The date shown above the message as written (e.g. 'Mon, Mar 2', 'Today', '3/2/26'), or empty" },
        time: { type: "string", description: "The time shown above or beside the message, e.g. '9:15 PM', or empty" },
        text: { type: "string", description: "The message text exactly as shown; [photo] for a picture" } }, required: ["side", "text"] } } }, required: ["messages"] } }
  };
  function messages(text, { hasImage = false } = {}) {
    return [
      { role: "system", content: "You read screenshots of text message threads. List every message bubble from top to bottom. Right-side bubbles (usually blue or green) were sent by the phone's owner: side \"me\". Left-side bubbles (usually gray) are from the other person: side \"them\". Copy each message's text exactly; don't fix spelling or summarize. Give the date and time headers as written above the messages they belong to. Leave out the status bar, keyboard, \"Delivered\" and \"Read\" labels. Reply with JSON only." },
      { role: "user", content: `${hasImage ? "The screenshot is attached." : "Only the screenshot's OCR text is available; the side may not be clear: use your best reading."}\n\nOCR text of the screenshot:\n${str(text).slice(0, 8000) || "[none]"}` }
    ];
  }
  /** A model's reply -> { contact, messages } with dates and times normalized; headers carry down to later messages */
  function fromModel(reply, { shotDate = "", year = 0 } = {}) {
    const r = reply && typeof reply === "object" ? reply : {};
    const list = Array.isArray(r.messages) ? r.messages : Array.isArray(r) ? r : [];
    const out = [];
    let curDate = "";
    for (const x of list) {
      if (!x || typeof x !== "object" || !str(x.text)) continue;
      const rawDate = str(x.date), rawTime = str(x.time);
      let date = "", time = hm(rawTime);
      if (rawDate) {
        const h = header(`${rawDate}${rawTime && !/\d[:.]\d{2}/.test(rawDate) ? ` ${rawTime}` : ""}`, { shotDate, year }) || header(rawDate, { shotDate, year });
        if (h) { date = h.date; time = time || h.time; }
        else date = day(rawDate, { year: year || (validIso(shotDate) ? Number(shotDate.slice(0, 4)) : 0) });
      }
      if (date) curDate = date;
      out.push({ side: SIDES.includes(x.side) ? x.side : "?", date: date || curDate, time, text: str(x.text).slice(0, 4000) });
    }
    return { contact: str(r.contact).slice(0, 120), messages: out };
  }

  const norm = t => str(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const sameMsg = (a, b) => norm(a.text) === norm(b.text) && (a.side === b.side || a.side === "?" || b.side === "?");
  /** How many messages at the start of b repeat the end of a (the longest such run of at least 1) */
  function overlap(a, b) {
    for (let k = Math.min(a.length, b.length); k >= 1; k--) {
      let ok = true;
      for (let i = 0; i < k && ok; i++) ok = sameMsg(a[a.length - k + i], b[i]);
      // A single short repeated line ("ok", "lol") isn't enough to say two screenshots overlap
      if (ok && (k > 1 || norm(b[0].text).length >= 12)) return k;
    }
    return 0;
  }

  function state(caseData) {
    const s = caseData.textShots && typeof caseData.textShots === "object" && !Array.isArray(caseData.textShots) ? caseData.textShots : {};
    if (!Array.isArray(s.threads)) s.threads = [];
    caseData.textShots = s;
    return s;
  }
  const threads = caseData => ((caseData && caseData.textShots && Array.isArray(caseData.textShots.threads)) ? caseData.textShots.threads : []);
  const find = (caseData, id) => threads(caseData).find(t => t.id === id) || null;

  function cleanMessages(list) {
    return (Array.isArray(list) ? list : []).map(m => ({
      side: SIDES.includes(m && m.side) ? m.side : "?",
      date: validIso(str(m && m.date)) ? str(m.date) : "",
      time: HM.test(str(m && m.time)) ? str(m.time) : hm(m && m.time),
      text: str(m && m.text).slice(0, 4000)
    })).filter(m => m.text);
  }

  /** A new thread from screenshots (exhibit uids, in order) */
  function addThread(caseData, { contact = "", me = "Me", exhibitUids = [] } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const uids = [...new Set((Array.isArray(exhibitUids) ? exhibitUids : []).map(str).filter(Boolean))];
    if (!uids.length) return { error: "Pick the screenshots of the thread." };
    const s = state(caseData);
    const taken = new Set(s.threads.flatMap(t => t.shots.map(x => x.exhibitUid)));
    const fresh = uids.filter(u => !taken.has(u));
    if (!fresh.length) return { error: "Those screenshots are already in a thread." };
    const t = { id: `T${s.threads.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`, contact: str(contact).slice(0, 120), me: str(me).slice(0, 60) || "Me",
      shots: fresh.map(u => ({ exhibitUid: u, date: "", status: "read", readBy: "text", messages: [] })), exhibitUid: "" };
    s.threads.push(t);
    return { thread: t, skipped: uids.length - fresh.length };
  }
  /** Stores what was read from one screenshot (unless the person already confirmed it) */
  function setShot(caseData, threadId, exhibitUid, { messages: msgs, readBy = "text", date, contact } = {}) {
    const t = find(caseData, threadId);
    if (!t) return { error: `No thread ${threadId}.` };
    const shot = t.shots.find(x => x.exhibitUid === exhibitUid);
    if (!shot) return { error: "That screenshot isn't in this thread." };
    if (date !== undefined) shot.date = validIso(str(date)) ? str(date) : "";
    if (contact && !t.contact) t.contact = str(contact).slice(0, 120);
    if (msgs !== undefined) {
      if (shot.status === "confirmed" && readBy !== "person") return { shot, kept: true };
      shot.messages = cleanMessages(msgs);
      shot.readBy = ["model", "text", "person"].includes(readBy) ? readBy : "text";
    }
    return { shot };
  }
  function confirmShot(caseData, threadId, exhibitUid, yes = true) {
    const t = find(caseData, threadId), shot = t && t.shots.find(x => x.exhibitUid === exhibitUid);
    if (!shot) return { error: "No such screenshot in the thread." };
    if (yes) {
      if (!shot.messages.length) return { error: "No messages read from this screenshot yet." };
      if (shot.messages.some(m => m.side === "?")) return { error: "Set who sent each message (me or them) before confirming." };
      const si = t.shots.indexOf(shot);
      if (joined(t).messages.some(m => m.shot === si && !m.date)) return { error: "Some messages have no date: set the day of the first message on this screenshot." };
    }
    shot.status = yes ? "confirmed" : "read";
    return { shot };
  }
  /** Moves a screenshot up (-1) or down (+1) in the thread's order */
  function moveShot(caseData, threadId, exhibitUid, by) {
    const t = find(caseData, threadId);
    if (!t) return false;
    const i = t.shots.findIndex(x => x.exhibitUid === exhibitUid), j = i + (by < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= t.shots.length) return false;
    [t.shots[i], t.shots[j]] = [t.shots[j], t.shots[i]];
    return true;
  }
  function removeThread(caseData, id) {
    const s = state(caseData), n = s.threads.length;
    s.threads = s.threads.filter(t => t.id !== id);
    return s.threads.length < n;
  }

  /** The thread's messages in order, joined where screenshots overlap: { messages: [{ ...m, shot, date }],
   *  joins: [{ after, overlap }], gaps: [{ after, before }], unconfirmed, undated } (shot = index in thread.shots) */
  function joined(thread, { confirmedOnly = false } = {}) {
    const out = [], joins = [], gaps = [];
    let prev = null, carry = "";
    (thread ? thread.shots : []).forEach((shot, si) => {
      if (confirmedOnly && shot.status !== "confirmed") return;
      let msgs = shot.messages.map(m => ({ ...m }));
      // The shot's own date fills messages before the first date header; later headers carry down
      let d = shot.date || "";
      for (const m of msgs) { if (m.date) d = m.date; else m.date = d || carry; }
      if (prev && prev.messages.length && msgs.length) {
        const k = overlap(prev.messages, msgs);
        if (k) { joins.push({ after: prev.index, overlap: k }); msgs = msgs.slice(k); }
        else gaps.push({ after: prev.index, before: si });
      }
      for (const m of msgs) out.push({ ...m, shot: si });
      if (out.length) carry = out[out.length - 1].date;
      prev = { index: si, messages: shot.messages };
    });
    return { messages: out, joins, gaps, unconfirmed: (thread ? thread.shots : []).filter(x => x.status !== "confirmed").length, undated: out.filter(m => !m.date).length };
  }

  const timeLabel = t => { if (!HM.test(t)) return ""; const h = Number(t.slice(0, 2)); return `${((h + 11) % 12) + 1}:${t.slice(3)} ${h < 12 ? "AM" : "PM"}`; };
  /** Pages for a message exhibit: one per day, messages numbered from 1, each with the screenshot it came from.
   *  shotLabel(exhibitUid) gives "Ex. 5" */
  function pages(thread, { shotLabel = () => "", perPage = 60 } = {}) {
    const j = joined(thread, { confirmedOnly: true });
    const title = `Text messages with ${thread.contact || "them"} (from screenshots)`;
    const out = [];
    j.messages.forEach((m, i) => {
      const n = i + 1, d = m.date || "undated";
      let p = out[out.length - 1];
      if (!p || p.day !== d || p.count >= perPage) { p = { day: d, first: n, last: n, count: 0, lines: [] }; out.push(p); }
      p.last = n; p.count++;
      const src = shotLabel(thread.shots[m.shot].exhibitUid);
      p.lines.push(`#${n}${m.time ? ` ${timeLabel(m.time)}` : ""}  ${m.side === "me" ? thread.me || "Me" : thread.contact || "Them"}: ${m.text}${src ? `  (${src})` : ""}`);
    });
    const pagesOut = out.map(p => ({ day: p.day, first: p.first, last: p.last,
      text: `${p.day} · ${title} · message${p.last !== p.first ? `s ${p.first}–${p.last}` : ` ${p.first}`}\n${p.lines.join("\n")}` }));
    if (pagesOut.length && j.gaps.length) pagesOut[pagesOut.length - 1].text += `\n\n[${j.gaps.length} place${j.gaps.length === 1 ? "" : "s"} where screenshots don't overlap; messages may be missing there.]`;
    return pagesOut;
  }

  /** The thread as a conversation for search and the agent */
  function conversation(thread) {
    const j = joined(thread);
    return { title: `Text messages with ${thread.contact || "them"} (from screenshots)`, participants: [thread.me || "Me", thread.contact || "Them"],
      messages: j.messages.map((m, i) => ({ n: i + 1, date: m.date, time: m.time, sender: m.side === "me" ? thread.me || "Me" : m.side === "them" ? thread.contact || "Them" : "?", text: m.text, shot: m.shot })),
      gaps: j.gaps, joins: j.joins, unconfirmed: j.unconfirmed };
  }

  /** Whether an exhibit looks like a phone screenshot of a thread */
  function looksLikeShot(exhibit) {
    const pg = exhibit && Array.isArray(exhibit.pages) ? exhibit.pages[0] : null;
    if (!pg || !/^data:image\//.test(str(pg.imageBase64))) return false;
    const name = `${str(exhibit.name)} ${str(pg.sourceFile)}`;
    if (/screenshot|screen[ _-]?shot|^img_\d+|scr_\d+/i.test(name)) return true;
    const t = str(pg.rawText || pg.textExtract || pg.extractedText || pg.text);
    return /imessage|text message|delivered|read \d|today \d|yesterday/i.test(t) && /\d{1,2}:\d{2}/.test(t);
  }

  return { hm, day, header, readText, SCHEMA, messages, fromModel, overlap, addThread, setShot, confirmShot, moveShot, removeThread, joined, pages, conversation, looksLikeShot, threads, find, cleanMessages };
});
