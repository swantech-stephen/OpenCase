// Email files (issue #125): reads .eml (MIME) and Outlook .msg files into headers, a body and attachments.
// Pure logic shared by the browser and the tests; no DOM code.
//
//   EmailFiles.isEmail(name)               -> true for .eml / .msg
//   EmailFiles.parse(name, bytes)          -> { from, to, cc, date (ISO or ""), subject, text, attachments: [{ name, type, bytes }] }
//   EmailFiles.pageText(email, notes)      -> the email as one page of text: the header block, then the body
//   EmailFiles.metadataFields(email)       -> { author, recipients, created, subject, ... } for the exhibit's metadata
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EmailFiles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const extOf = name => (/\.([a-z0-9]+)$/i.exec(String(name || "")) || [])[1]?.toLowerCase() || "";
  const isEmail = name => ["eml", "msg"].includes(extOf(name));
  const toBytes = b => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new TextEncoder().encode(String(b || "")));

  // --- Text decoding ----------------------------------------------------------------------------
  function decodeBytes(bytes, charset) {
    const cs = String(charset || "utf-8").toLowerCase().replace(/^"|"$/g, "");
    try { return new TextDecoder(cs === "us-ascii" ? "utf-8" : cs).decode(bytes); }
    catch { return new TextDecoder("utf-8").decode(bytes); }
  }
  const latin1 = bytes => { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return s; };
  const binary = str => { const out = new Uint8Array(str.length); for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff; return out; };
  function base64Bytes(s) {
    const clean = String(s).replace(/[^A-Za-z0-9+/]/g, "");
    const T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const out = new Uint8Array(Math.floor(clean.length * 3 / 4));
    let buf = 0, bits = 0, n = 0;
    for (const ch of clean) {
      buf = (buf << 6) | T.indexOf(ch); bits += 6;
      if (bits >= 8) { bits -= 8; out[n++] = (buf >> bits) & 0xff; }
    }
    return out.slice(0, n);
  }
  function qpBytes(s, header) {
    const str = header ? String(s).replace(/_/g, " ") : String(s).replace(/=\r?\n/g, "");
    const out = [];
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "=" && /^[0-9A-F]{2}$/i.test(str.substr(i + 1, 2))) { out.push(parseInt(str.substr(i + 1, 2), 16)); i += 2; }
      else out.push(str.charCodeAt(i) & 0xff);
    }
    return new Uint8Array(out);
  }
  /** RFC 2047 encoded words in headers: =?utf-8?B?...?= and =?iso-8859-1?Q?...?= */
  const decodeWords = s => String(s || "")
    .replace(/(=\?[^?]+\?[BQ]\?[^?]*\?=)\s+(?==\?)/gi, "$1")
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, text) => decodeBytes(enc.toUpperCase() === "B" ? base64Bytes(text) : qpBytes(text, true), cs));

  // --- MIME (.eml) ------------------------------------------------------------------------------
  function splitHead(raw) {
    const m = /\r?\n\r?\n/.exec(raw);
    return m ? [raw.slice(0, m.index), raw.slice(m.index + m[0].length)] : [raw, ""];
  }
  function headersOf(head) {
    const out = {};
    head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach(line => {
      const i = line.indexOf(":");
      if (i < 1) return;
      const key = line.slice(0, i).trim().toLowerCase();
      if (!(key in out)) out[key] = line.slice(i + 1).trim();
    });
    return out;
  }
  function param(value, name) {
    const m = new RegExp(`${name}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(value || "");
    if (!m) return "";
    const v = m[1] ?? m[2];
    const ext = /^([^']*)'[^']*'(.*)$/.exec(v); // RFC 2231: utf-8''na%C3%AFve.pdf
    if (ext) { try { return decodeURIComponent(ext[2]); } catch { return ext[2]; } }
    return decodeWords(v);
  }
  function bodyBytes(body, encoding) {
    const enc = String(encoding || "").toLowerCase();
    if (enc === "base64") return base64Bytes(body);
    if (enc === "quoted-printable") return qpBytes(body);
    return binary(body);
  }
  const htmlToText = html => String(html)
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  /** Walks one MIME part (raw is a latin-1 "binary" string) into texts / htmls / attachments */
  function walk(raw, acc, depth = 0) {
    const [head, body] = splitHead(raw);
    const h = headersOf(head);
    const type = (h["content-type"] || "text/plain").split(";")[0].trim().toLowerCase();
    const disposition = h["content-disposition"] || "";
    const filename = param(disposition, "filename") || param(h["content-type"], "name");
    if (type.startsWith("multipart/") && depth < 10) {
      const boundary = param(h["content-type"], "boundary");
      if (!boundary) return;
      const parts = body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?[ \\t]*\\r?\\n?`));
      parts.slice(1).forEach(p => { if (p.trim()) walk(p, acc, depth + 1); });
      return;
    }
    const bytes = bodyBytes(body, h["content-transfer-encoding"]);
    const isAttachment = /^attachment/i.test(disposition) || (filename && !type.startsWith("text/")) || (filename && /^attachment/i.test(disposition));
    if (type === "message/rfc822" && !filename) { acc.attachments.push({ name: "Attached message.eml", type, bytes }); return; }
    if (!isAttachment && type === "text/plain") acc.texts.push(decodeBytes(bytes, param(h["content-type"], "charset")));
    else if (!isAttachment && type === "text/html") acc.htmls.push(decodeBytes(bytes, param(h["content-type"], "charset")));
    else if (filename || isAttachment) acc.attachments.push({ name: filename || `attachment-${acc.attachments.length + 1}`, type, bytes });
  }

  function isoDate(s) {
    const t = Date.parse(String(s || "").replace(/\s*\([^)]*\)\s*$/, ""));
    return Number.isFinite(t) ? new Date(t).toISOString() : "";
  }

  /** The date as the sender's clock showed it, with its offset: "Mon, 3 Mar 2025 21:30 -0500" -> "2025-03-03T21:30-05:00".
   *  Converting to UTC instead would put an evening email on the next day. */
  const ZONES = { UT: "+0000", GMT: "+0000", Z: "+0000", EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500",
    MST: "-0700", MDT: "-0600", PST: "-0800", PDT: "-0700" };
  function writtenDate(s) {
    let raw = String(s || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    // Old zone names (RFC 5322 section 4.3) become offsets; a date with no zone keeps its clock time as written
    const named = raw.match(/\s(UT|GMT|Z|[ECMP][SD]T)$/i);
    if (named) raw = `${raw.slice(0, named.index)} ${ZONES[named[1].toUpperCase()]}`;
    else if (!/([+-])(\d{2}):?(\d{2})$/.test(raw) && /\d{1,2}:\d{2}(:\d{2})?$/.test(raw)) raw = `${raw} +0000`;
    const t = Date.parse(raw);
    if (!Number.isFinite(t)) return "";
    const z = raw.match(/([+-])(\d{2}):?(\d{2})$/);
    const mins = z ? (z[1] === "-" ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3])) : 0;
    const d = new Date(t + mins * 60000);
    const pad = n => String(n).padStart(2, "0");
    const off = `${mins < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(mins) / 60))}:${pad(Math.abs(mins) % 60)}`;
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${off}`;
  }

  function parseEml(bytes) {
    const raw = latin1(bytes);
    const [head] = splitHead(raw);
    const h = headersOf(head);
    const acc = { texts: [], htmls: [], attachments: [] };
    walk(raw, acc);
    const header = k => decodeWords(decodeBytes(binary(h[k] || ""), "utf-8"));
    return {
      from: header("from"), to: header("to"), cc: header("cc"),
      date: isoDate(h.date), local: writtenDate(h.date), subject: header("subject"),
      text: (acc.texts.join("\n\n") || acc.htmls.map(htmlToText).join("\n\n")).replace(/\r\n/g, "\n").trim(),
      attachments: acc.attachments
    };
  }

  // --- Outlook .msg (a Compound File Binary) ---------------------------------------------------
  function readCfb(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 512 || dv.getUint32(0, true) !== 0xe011cfd0 || dv.getUint32(4, true) !== 0xe11ab1a1) throw new Error("Not an Outlook message file.");
    const secSize = 1 << dv.getUint16(30, true), miniSize = 1 << dv.getUint16(32, true);
    const dirStart = dv.getUint32(48, true), miniCutoff = dv.getUint32(56, true);
    const miniFatStart = dv.getUint32(60, true), difStart = dv.getUint32(68, true), difCount = dv.getUint32(72, true);
    const sector = n => bytes.subarray(512 + n * secSize, 512 + (n + 1) * secSize);
    const fatSectors = [];
    for (let i = 0; i < 109; i++) { const s = dv.getUint32(76 + i * 4, true); if (s < 0xfffffffa) fatSectors.push(s); }
    let dif = difStart;
    for (let k = 0; k < difCount && dif < 0xfffffffa; k++) {
      const sd = new DataView(sector(dif).buffer, sector(dif).byteOffset, secSize);
      for (let i = 0; i < secSize / 4 - 1; i++) { const s = sd.getUint32(i * 4, true); if (s < 0xfffffffa) fatSectors.push(s); }
      dif = sd.getUint32(secSize - 4, true);
    }
    const fat = [];
    fatSectors.forEach(s => { const sd = new DataView(bytes.buffer, bytes.byteOffset + 512 + s * secSize, secSize); for (let i = 0; i < secSize / 4; i++) fat.push(sd.getUint32(i * 4, true)); });
    const chain = (start, table) => { const out = []; let s = start; const seen = new Set(); while (s < 0xfffffffa && !seen.has(s) && s < table.length) { seen.add(s); out.push(s); s = table[s]; } return out; };
    const readBig = (start, size) => { const parts = chain(start, fat).map(sector); const out = new Uint8Array(parts.length * secSize); parts.forEach((p, i) => out.set(p, i * secSize)); return size == null ? out : out.subarray(0, size); };
    const dirBytes = readBig(dirStart);
    const entries = [];
    for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
      const d = new DataView(dirBytes.buffer, dirBytes.byteOffset + o, 128);
      const nameLen = d.getUint16(64, true);
      let name = ""; for (let i = 0; i + 1 < nameLen - 2 + 1 && i < 64; i += 2) { const c = d.getUint16(i, true); if (!c) break; name += String.fromCharCode(c); }
      entries.push({ name, type: d.getUint8(66), left: d.getUint32(68, true), right: d.getUint32(72, true), child: d.getUint32(76, true), start: d.getUint32(116, true), size: d.getUint32(120, true) });
    }
    const root = entries[0];
    const miniStream = root ? readBig(root.start, root.size) : new Uint8Array();
    const miniFatBytes = miniFatStart < 0xfffffffa ? readBig(miniFatStart) : new Uint8Array();
    const miniFat = []; for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset + i, 4).getUint32(0, true));
    const read = e => {
      if (e.size < miniCutoff) {
        const parts = chain(e.start, miniFat); const out = new Uint8Array(parts.length * miniSize);
        parts.forEach((s, i) => out.set(miniStream.subarray(s * miniSize, (s + 1) * miniSize), i * miniSize));
        return out.subarray(0, e.size);
      }
      return readBig(e.start, e.size);
    };
    /** The children of a storage, by name */
    const children = idx => {
      const out = {}; const stack = [entries[idx].child]; const seen = new Set();
      while (stack.length) { const i = stack.pop(); if (i >= entries.length || seen.has(i)) continue; seen.add(i); const e = entries[i]; out[e.name] = Object.assign({ index: i }, e); stack.push(e.left, e.right); }
      return out;
    };
    return { entries, read, children };
  }

  function parseMsg(bytes) {
    const cfb = readCfb(bytes);
    const props = (storageIndex) => {
      const kids = cfb.children(storageIndex);
      const get = (id) => {
        const u = kids[`__substg1.0_${id}001F`], a = kids[`__substg1.0_${id}001E`], b = kids[`__substg1.0_${id}0102`];
        if (u) return new TextDecoder("utf-16le").decode(cfb.read(u)).replace(/\0+$/, "");
        if (a) return decodeBytes(cfb.read(a), "windows-1252").replace(/\0+$/, "");
        if (b) return cfb.read(b);
        return "";
      };
      return { kids, get };
    };
    const top = props(0);
    // Dates live in the fixed-size property stream: 32-byte header at the top level, 16-byte entries
    let date = "";
    const ps = top.kids["__properties_version1.0"];
    if (ps) {
      const p = cfb.read(ps); const dv = new DataView(p.buffer, p.byteOffset, p.byteLength);
      for (let o = 32; o + 16 <= p.length; o += 16) {
        const tag = dv.getUint32(o, true);
        if (tag === 0x00390040 || (tag === 0x0e060040 && !date)) {
          const ft = dv.getUint32(o + 8, true) + dv.getUint32(o + 12, true) * 4294967296;
          const ms = ft / 10000 - 11644473600000;
          if (ms > 0) date = new Date(ms).toISOString();
        }
      }
    }
    const senderName = top.get("0C1A"), senderEmail = top.get("5D01") || top.get("0C1F");
    let text = top.get("1000");
    if (!text) { const html = top.get("1013"); text = typeof html === "string" ? htmlToText(html) : html && html.length ? htmlToText(decodeBytes(html, "utf-8")) : ""; }
    const attachments = [];
    Object.keys(top.kids).filter(k => /^__attach_version1\.0_#/.test(k)).sort().forEach(k => {
      const a = props(top.kids[k].index);
      const data = a.get("3701");
      if (!(data instanceof Uint8Array)) return; // embedded messages and OLE objects are left out
      attachments.push({ name: a.get("3707") || a.get("3704") || a.get("3001") || `attachment-${attachments.length + 1}`, type: a.get("370E") || "", bytes: data });
    });
    return {
      from: senderName && senderEmail && senderName !== senderEmail ? `${senderName} <${senderEmail}>` : senderName || senderEmail || "",
      to: top.get("0E04"), cc: top.get("0E03"), date, subject: top.get("0037"),
      text: String(text || "").replace(/\r\n/g, "\n").trim(),
      attachments
    };
  }

  function parse(name, data) {
    const bytes = toBytes(data);
    const looksCfb = bytes.length > 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    return looksCfb || extOf(name) === "msg" && looksCfb ? parseMsg(bytes) : parseEml(bytes);
  }

  const dateText = iso => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;
  };

  /** The email as a page: header lines, a blank line, then the body. notes: extra lines such as where its attachments went */
  function pageText(email, notes = []) {
    const e = email || {};
    const lines = [["From", e.from], ["To", e.to], ["Cc", e.cc], ["Date", dateText(e.date)], ["Subject", e.subject]]
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
    return [lines.join("\n"), (notes || []).filter(Boolean).join("\n"), e.text || "(no message text)"].filter(Boolean).join("\n\n");
  }

  function metadataFields(email) {
    const e = email || {};
    const recipients = [e.to, e.cc].filter(Boolean).join("; ");
    const fields = { from: e.from || "", to: e.to || "", cc: e.cc || "", subject: e.subject || "", author: e.from || "", recipients, attachmentCount: (e.attachments || []).length };
    if (e.date) fields.created = e.date;
    return fields;
  }

  return { isEmail, parse, parseEml, writtenDate, parseMsg, pageText, metadataFields, decodeWords, htmlToText };
});
