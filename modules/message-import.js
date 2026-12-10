// Phone and social media message imports (issue #212): reads the official exports (WhatsApp chat export,
// Android "SMS Backup & Restore" XML, Facebook / Instagram "Download your information" JSON, and CSV exports
// such as iMazing's) into conversations, filters them by date and person, and lays each one out as pages, one
// per day, with every message numbered so it can be cited as #[Exhibit 4, msg 132]. No DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MessageImport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const pad = n => String(n).padStart(2, "0");
  // Times are kept as local wall-clock "YYYY-MM-DDTHH:MM:SS" (exports with epoch times are converted in the
  // given offset, default the importing computer's), since that's what the phone showed.
  const localIso = (ms, tzOffsetMin) => {
    const d = new Date(ms - (tzOffsetMin == null ? new Date(ms).getTimezoneOffset() : tzOffsetMin) * 60000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  };

  /* ---------- WhatsApp: "12/31/23, 9:15 PM - Name: text" (Android) or "[12/31/23, 9:15:02 PM] Name: text" (iPhone) ---------- */
  const WA_LINE = /^‎?\[?(\d{1,4})[./-](\d{1,2})[./-](\d{2,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:-|–)?\s*(.*)$/;
  function whatsapp(text, { dayFirst = null, name = "WhatsApp chat" } = {}) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const raw = [];
    for (const line of lines) {
      const m = line.match(WA_LINE);
      if (m) raw.push({ m, rest: [] });
      else if (raw.length) raw[raw.length - 1].rest.push(line);
    }
    if (!raw.length) return [];
    // Day before month when any first number is over 12 (or the year comes first)
    const df = dayFirst != null ? dayFirst : raw.some(r => Number(r.m[1]) > 12 && Number(r.m[1]) < 100);
    const messages = [];
    for (const { m, rest } of raw) {
      let [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
      let year, month, day;
      if (a > 999) { year = a; month = b; day = y; } else { year = y < 100 ? 2000 + y : y; [month, day] = df ? [b, a] : [a, b]; }
      let hour = Number(m[4]);
      const ampm = (m[7] || "").toLowerCase().replace(/[.\s]/g, "");
      if (ampm === "pm" && hour < 12) hour += 12;
      if (ampm === "am" && hour === 12) hour = 0;
      const at = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${m[5]}:${m[6] || "00"}`;
      const body = [m[8], ...rest].join("\n").replace(/‎/g, "");
      const sm = body.match(/^([^:]{1,80}?):\s([\s\S]*)$/);
      if (!sm) { messages.push({ at, sender: "", text: body.trim(), attachments: [], system: true }); continue; }
      let t = sm[2];
      const attachments = [];
      t = t.replace(/<attached:\s*([^>]+)>/g, (_, f) => { attachments.push(f.trim()); return ""; });
      t = t.replace(/^(\S+\.\w{2,5}) \((?:file attached|archivo adjunto|fichier joint|Datei angehängt)\)/m, (_, f) => { attachments.push(f.trim()); return ""; });
      messages.push({ at, sender: sm[1].trim(), text: t.trim(), attachments });
    }
    return [{ title: name, messages }];
  }

  /* ---------- Android "SMS Backup & Restore" XML ---------- */
  const attrs = tag => {
    const out = {};
    for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = m[2].replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    return out;
  };
  function smsXml(xml, { me = "Me", tzOffsetMin } = {}) {
    const byAddr = new Map();
    const add = (addr, name, msg) => {
      const key = String(addr || "unknown").replace(/[^\d+]/g, "").replace(/^\+?1(?=\d{10}$)/, "") || addr;
      if (!byAddr.has(key)) byAddr.set(key, { title: name && name !== "(Unknown)" ? `${name} (${addr})` : String(addr), contact: name || addr, messages: [] });
      byAddr.get(key).messages.push(msg);
    };
    for (const m of String(xml || "").matchAll(/<sms\b[^>]*\/?>/g)) {
      const a = attrs(m[0]);
      const sent = a.type === "2";
      const name = a.contact_name && a.contact_name !== "(Unknown)" ? a.contact_name : a.address;
      add(a.address, a.contact_name, { at: localIso(Number(a.date), tzOffsetMin), sender: sent ? me : name, text: a.body || "", attachments: [] });
    }
    for (const m of String(xml || "").matchAll(/<mms\b([^>]*)>([\s\S]*?)<\/mms>/g)) {
      const a = attrs(m[1]);
      const sent = a.msg_box === "2";
      const name = a.contact_name && a.contact_name !== "(Unknown)" ? a.contact_name : a.address;
      const texts = [], attachments = [], media = [];
      for (const p of m[2].matchAll(/<part\b[^>]*\/?>/g)) {
        const pa = attrs(p[0]);
        if (pa.ct === "text/plain") texts.push(pa.text || "");
        else if (pa.ct && pa.ct !== "application/smil") {
          const fname = pa.name && pa.name !== "null" ? pa.name : (pa.cl && pa.cl !== "null" ? pa.cl : `attachment.${(pa.ct.split("/")[1] || "bin")}`);
          attachments.push(fname);
          if (pa.data) media.push({ name: fname, type: pa.ct, base64: pa.data });
        }
      }
      add(a.address, a.contact_name, { at: localIso(Number(a.date) < 1e11 ? Number(a.date) * 1000 : Number(a.date), tzOffsetMin), sender: sent ? me : name, text: texts.join("\n"), attachments, media });
    }
    return [...byAddr.values()].map(c => ({ ...c, messages: c.messages.sort((x, y) => x.at.localeCompare(y.at)) }));
  }

  /* ---------- Facebook Messenger / Instagram JSON ---------- */
  // Their exports write UTF-8 bytes as one character each ("Ã©" for "é"): turn them back into text
  const fbText = s => { try { return decodeURIComponent(escape(String(s || ""))); } catch { return String(s || ""); } };
  function facebookJson(json, { tzOffsetMin } = {}) {
    const data = typeof json === "string" ? JSON.parse(json) : json;
    if (!data || !Array.isArray(data.messages)) return [];
    const people = (data.participants || []).map(p => fbText(p.name));
    const messages = data.messages.map(m => ({
      at: localIso(Number(m.timestamp_ms), tzOffsetMin),
      sender: fbText(m.sender_name),
      text: fbText(m.content || (m.share && m.share.link) || ""),
      attachments: [...(m.photos || []), ...(m.videos || []), ...(m.audio_files || []), ...(m.files || []), ...(m.gifs || [])].map(x => String(x.uri || "").split("/").pop()).filter(Boolean)
    })).sort((x, y) => x.at.localeCompare(y.at));
    return [{ title: fbText(data.title) || people.join(", ") || "Messages", participants: people, messages }];
  }

  /* ---------- CSV (iMazing and similar) ---------- */
  function parseCsv(text) {
    const rows = []; let row = [], cell = "", q = false;
    const s = String(text || "").replace(/^﻿/, "");
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  function parseWhen(v) {
    const s = String(v || "").trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}T${pad(m[4])}:${m[5]}:${m[6] || "00"}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/);
    if (m) {
      let h = Number(m[4]); const ap = (m[7] || "").toLowerCase();
      if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
      const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
      return `${y}-${pad(m[1])}-${pad(m[2])}T${pad(h)}:${m[5]}:${m[6] || "00"}`;
    }
    return "";
  }
  function csv(text, { me = "Me" } = {}) {
    const rows = parseCsv(text);
    if (rows.length < 2) return [];
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = (...res) => { for (const re of res) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
    const cDate = col(/^message date$/, /^date$/, /date|time/), cSender = col(/^sender name$/, /^sender$/, /^from$/, /sender|author|from/),
      cText = col(/^text$/, /^body$/, /^message$/, /text|body|message|content/), cAtt = col(/^attachment$/, /attachment/),
      cConv = col(/^chat session$/, /conversation|chat|thread/), cType = col(/^type$/, /direction/);
    if (cDate < 0 || cText < 0) return [];
    const byConv = new Map();
    for (const r of rows.slice(1)) {
      const at = parseWhen(r[cDate]);
      if (!at) continue;
      const outgoing = cType >= 0 && /out|sent/i.test(r[cType] || "");
      const conv = cConv >= 0 ? (r[cConv] || "Messages") : "Messages";
      if (!byConv.has(conv)) byConv.set(conv, { title: conv, messages: [] });
      byConv.get(conv).messages.push({ at, sender: outgoing ? me : ((cSender >= 0 && r[cSender]) || (outgoing ? me : conv)), text: r[cText] || "", attachments: cAtt >= 0 && r[cAtt] ? [r[cAtt].split(/[\\/]/).pop()] : [] });
    }
    return [...byConv.values()].map(c => ({ ...c, messages: c.messages.sort((x, y) => x.at.localeCompare(y.at)) }));
  }

  /** What kind of export a file is, from its name and text */
  function detect(name, text) {
    const n = String(name || "").toLowerCase(), t = String(text || "").slice(0, 4000);
    if (/<smses\b|<sms\s|<mms\s/.test(t)) return "sms-xml";
    if (/\.json$/.test(n) && /"messages"\s*:/.test(t) && /"sender_name"/.test(t)) return /instagram/.test(n + t) ? "instagram" : "facebook";
    if (/\.csv$/.test(n)) return "csv";
    if (/\.txt$/.test(n) && t.split("\n").slice(0, 10).some(l => WA_LINE.test(l) && /:\s/.test(l))) return "whatsapp";
    return "";
  }
  /** Conversations in an export (text already read; zips are unpacked by the caller) */
  function parse(name, text, opts = {}) {
    const kind = detect(name, text);
    const out = kind === "whatsapp" ? whatsapp(text, { ...opts, name: String(name).replace(/\.txt$/i, "").replace(/^WhatsApp Chat (?:with|-) /i, "WhatsApp: ") })
      : kind === "sms-xml" ? smsXml(text, opts)
      : kind === "facebook" || kind === "instagram" ? facebookJson(text, opts).map(c => ({ ...c, title: `${kind === "instagram" ? "Instagram" : "Messenger"}: ${c.title}` }))
      : kind === "csv" ? csv(text, opts) : [];
    return out.map(c => ({ ...c, kind, participants: c.participants || [...new Set(c.messages.map(m => m.sender).filter(Boolean))] }));
  }

  /** Keep the messages in a date range (YYYY-MM-DD, inclusive) and, if people are given, the ones they sent */
  function filter(conv, { from = "", to = "", people = null } = {}) {
    const keep = people && people.length ? new Set(people) : null;
    return { ...conv, messages: conv.messages.filter(m => (!from || m.at.slice(0, 10) >= from) && (!to || m.at.slice(0, 10) <= to) && (!keep || m.system || keep.has(m.sender))) };
  }

  const timeLabel = at => { const h = Number(at.slice(11, 13)); return `${((h + 11) % 12) + 1}:${at.slice(14, 16)} ${h < 12 ? "AM" : "PM"}`; };
  /** Pages for an exhibit: one per day (long days split every perPage messages), messages numbered from 1 */
  function pages(conv, { perPage = 60 } = {}) {
    const out = [];
    conv.messages.forEach((m, i) => {
      const n = i + 1, day = m.at.slice(0, 10);
      let page = out[out.length - 1];
      if (!page || page.day !== day || page.count >= perPage) { page = { day, first: n, last: n, count: 0, lines: [], media: [] }; out.push(page); }
      page.last = n; page.count++;
      const att = m.attachments && m.attachments.length ? ` [attachment: ${m.attachments.join(", ")}]` : "";
      page.lines.push(m.system ? `#${n} ${timeLabel(m.at)}  — ${m.text}` : `#${n} ${timeLabel(m.at)}  ${m.sender}: ${m.text}${att}`);
      for (const a of m.attachments || []) page.media.push({ msg: n, name: a });
    });
    return out.map(p => ({ day: p.day, first: p.first, last: p.last, media: p.media,
      text: `${p.day} · ${conv.title} · message${p.last !== p.first ? `s ${p.first}–${p.last}` : ` ${p.first}`}\n${p.lines.join("\n")}` }));
  }

  /** The page (0-based) of a numbered message, from the pages' ranges */
  const pageOfMessage = (pageRanges, n) => (pageRanges || []).findIndex(r => r && n >= r[0] && n <= r[1]);

  return { detect, parse, whatsapp, smsXml, facebookJson, csv, filter, pages, pageOfMessage, parseCsv };
});
