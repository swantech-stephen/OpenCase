// Import a mailbox (issue #365): an mbox file (Google Takeout, Thunderbird, Apple Mail export) or a folder of .eml
// files. Pure logic shared with the tests (no DOM): finding where each message starts in an mbox, reading the
// headers that tie a thread together, picking the likely emails from the case's people, dates and words, and the
// subagent prompt that names the relevant ones with a reason. Nothing is added here: the person ticks what to keep,
// and each kept email goes through the same path as a single .eml (process-email-file.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MailboxImport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const emailFiles = () => (isNode ? require("./email-files") : self.EmailFiles);
  const triage = () => (isNode ? require("./phone-triage") : self.PhoneTriage);
  const privilege = () => (isNode ? require("./privilege-screen") : self.PrivilegeScreen);
  const str = v => (v == null ? "" : String(v));
  const norm = s => str(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9@.+ ]+/g, " ").replace(/\s+/g, " ").trim();
  const BATCH = 20;         // emails per subagent
  const SNIPPET = 1500;     // characters of each email the subagent reads

  const latin1 = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return s; };
  const toBytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };

  /** Offsets (base + i) where an mbox message starts: a line beginning "From " at the very start or after a newline.
   *  prev is the byte before this chunk (10 for a newline), so a chunked read finds starts across chunk edges. */
  function messageStarts(bytes, base = 0, prev = 10) {
    const out = [];
    for (let i = 0; i + 5 <= bytes.length; i++) {
      if (bytes[i] !== 70 || bytes[i + 1] !== 114 || bytes[i + 2] !== 111 || bytes[i + 3] !== 109 || bytes[i + 4] !== 32) continue;
      const before = i ? bytes[i - 1] : prev;
      if (before === 10) out.push(base + i);
    }
    return out;
  }

  const isMbox = bytes => bytes && bytes.length >= 5 && latin1(bytes.subarray(0, 5)) === "From ";

  /** One mbox message (with its "From " line) → the bytes of a plain .eml: the separator line dropped and
   *  ">From " lines unquoted (mboxrd quotes them so they aren't read as a new message) */
  function toEml(bytes) {
    let s = latin1(bytes);
    if (s.startsWith("From ")) { const nl = s.indexOf("\n"); s = nl < 0 ? "" : s.slice(nl + 1); }
    s = s.replace(/^>(>*From )/gm, "$1").replace(/(\r?\n)+$/, "\n");
    return toBytes(s);
  }

  /** The headers that thread email together (Message-ID, In-Reply-To, References), unfolded */
  function threadHeaders(bytes) {
    const s = latin1(bytes.subarray(0, Math.min(bytes.length, 64 * 1024)));
    const end = s.search(/\r?\n\r?\n/);
    const head = (end < 0 ? s : s.slice(0, end)).replace(/\r?\n[ \t]+/g, " ");
    const get = name => { const m = head.match(new RegExp(`^${name}:[ \\t]*(.*)$`, "im")); return m ? m[1].trim() : ""; };
    const ids = v => (v.match(/<[^<>\s]+>/g) || []).map(x => x.toLowerCase());
    return { messageId: ids(get("Message-ID"))[0] || "", inReplyTo: ids(get("In-Reply-To"))[0] || "", references: ids(get("References")) };
  }

  /** A subject without Re:/Fwd: prefixes, for keeping a conversation together */
  function baseSubject(subject) {
    let s = str(subject).trim();
    for (let i = 0; i < 10; i++) { const t = s.replace(/^\s*(re|fw|fwd|aw|sv|vs|antw|rv|tr|external)\s*(\[\d+\])?\s*:\s*/i, "").replace(/^\s*\[(ext|external|caution[^\]]*|warning[^\]]*|spam|suspected spam)\]\s*/i, ""); if (t === s) break; s = t; }
    return s.replace(/\s+/g, " ").trim();
  }

  /** Parse one email's bytes (.eml, or an mbox message) into what the import keeps: headers, text, attachment names */
  function readEmail(bytes, extra = {}) {
    const eml = isMbox(bytes) ? toEml(bytes) : bytes;
    const e = emailFiles().parseEml(eml);
    const th = threadHeaders(eml);
    return {
      ...extra, from: e.from, to: e.to, cc: e.cc, date: e.date, local: e.local || "", subject: e.subject, text: e.text,
      attachments: (e.attachments || []).map(a => a.name), size: bytes.length, ...th
    };
  }

  /** The same email seen twice (a Takeout mbox repeats mail across labels) keeps one copy */
  function keyOf(e) {
    if (e.messageId) return e.messageId;
    return `${norm(e.from)}|${str(e.date)}|${norm(e.subject)}|${norm(str(e.text).slice(0, 400))}`;
  }
  function dedupe(emails) {
    const seen = new Set(); const out = []; let dropped = 0;
    for (const e of emails) { const k = keyOf(e); if (seen.has(k)) { dropped++; continue; } seen.add(k); out.push(e); }
    return { emails: out, dropped };
  }

  /** Group into conversations: replies join what they answer (Message-ID chain), else by the base subject */
  function threads(emails) {
    const byId = new Map(emails.filter(e => e.messageId).map(e => [e.messageId, e]));
    const parent = new Map();
    const root = e => { let cur = e; const seen = new Set(); while (cur && !seen.has(cur)) { seen.add(cur); const p = parent.get(cur); if (!p) return cur; cur = p; } return cur; };
    emails.forEach(e => { const ref = [e.inReplyTo, ...[...(e.references || [])].reverse()].find(id => id && byId.has(id) && byId.get(id) !== e); if (ref) parent.set(e, byId.get(ref)); });
    const bySubject = new Map(); const groups = new Map();
    emails.forEach(e => {
      const r = root(e);
      let key = r.__thread;
      if (!key) {
        const subj = norm(baseSubject(r.subject));
        key = subj && bySubject.has(subj) ? bySubject.get(subj) : `t${groups.size + 1}`;
        if (subj && !bySubject.has(subj)) bySubject.set(subj, key);
        Object.defineProperty(r, "__thread", { value: key, enumerable: false, writable: true });
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(e);
    });
    return [...groups.entries()].map(([id, list]) => {
      list.sort((a, b) => str(a.date).localeCompare(str(b.date)));
      return { id, subject: baseSubject(list[0].subject) || "(no subject)", emails: list };
    });
  }

  /** What the import looks for: the phone search's case profile, plus the email addresses listed under People */
  function caseProfile(caseData, opts = {}) {
    const p = triage().caseProfile(caseData, opts);
    const addrs = (caseData && caseData.people || []).filter(x => x && !x.proposed).map(x => ({ name: str(x.name), role: str(x.role), emails: (str(x.contact).match(/[^\s,;<>]+@[^\s,;<>]+/g) || []).map(a => a.toLowerCase()) }));
    return { ...p, addresses: addrs.filter(a => a.emails.length) };
  }

  const inRange = (profile, at) => { const d = str(at).slice(0, 10); if (!d) return true; return (!profile.from || d >= profile.from) && (!profile.to || d <= profile.to); };

  /** Who in the case an email is with (by address, then by name in From/To/Cc) */
  function peopleIn(profile, e) {
    const head = `${str(e.from)} ${str(e.to)} ${str(e.cc)}`.toLowerCase();
    const found = new Set();
    profile.addresses.forEach(a => { if (a.emails.some(x => head.includes(x))) found.add(a.name); });
    const h = ` ${norm(head)} `;
    profile.people.forEach(p => { if (p.names.some(n => norm(n).length >= 3 && h.includes(` ${norm(n)} `))) found.add(p.name); });
    return [...found];
  }

  /** Conversations ranked for the case: with the case's people, or mentioning its people and words; in the dates */
  function rank(profile, convs, { all = false } = {}) {
    const kw = new Set(profile.keywords);
    const nameWords = profile.people.flatMap(p => p.names.map(norm)).filter(n => n.length >= 3);
    return convs.map(t => {
      const emails = t.emails.filter(e => inRange(profile, e.local || e.date));
      const who = new Set(); let hits = 0;
      emails.forEach(e => {
        peopleIn(profile, e).forEach(n => who.add(n));
        const body = ` ${norm(`${e.subject} ${str(e.text).slice(0, 20000)}`)} `;
        if (nameWords.some(n => body.includes(` ${n} `))) hits += 3;
        body.split(" ").forEach(w => { if (kw.has(w)) hits++; });
      });
      const why = [who.size ? `with ${[...who].join(", ")}` : "", hits ? `${hits} mention${hits === 1 ? "" : "s"} of the case's people or words` : ""].filter(Boolean).join("; ");
      return { id: t.id, subject: t.subject, count: emails.length, total: t.emails.length, first: emails[0] ? emails[0].local || emails[0].date : "", last: emails.length ? emails[emails.length - 1].local || emails[emails.length - 1].date : "", score: who.size * 50 + hits, why, picked: Boolean(who.size || hits >= 3) };
    }).filter(r => r.count && (all || r.picked)).sort((a, b) => b.score - a.score || str(b.last).localeCompare(str(a.last)));
  }

  /** Emails in the ticked conversations and date range, cut into subagent-sized batches (numbered from 1) */
  function batchesOf(profile, convs, size = BATCH) {
    const list = convs.flatMap(t => t.emails.filter(e => inRange(profile, e.local || e.date)).map(e => ({ thread: t.id, e })));
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size).map((x, j) => ({ n: i + j + 1, ...x })));
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: { name: "mailbox_emails", strict: true, schema: {
      type: "object", additionalProperties: false, required: ["relevant"],
      properties: { relevant: { type: "array", items: { type: "object", additionalProperties: false, required: ["n", "reason", "strength"],
        properties: { n: { type: "integer" }, reason: { type: "string" }, strength: { type: "string", enum: ["strong", "possible"] } } } } }
    } }
  };

  const SYSTEM = "You help a person organize their own email for their court case. You do not give legal advice. You only point out which emails relate to the case, so the person can decide what to keep as evidence. Be inclusive of anything that could matter (admissions, promises, threats, payments, dates, agreements, denials, notices, or anything about the case's people or events), but skip newsletters, ads and mail that has nothing to do with the case.";

  // "2025-03-03T21:30-05:00" -> "2025-03-03 21:30 (UTC-05:00)": the sender's own clock, with its zone
  const when = at => { const s = str(at); const z = s.match(/([+-]\d{2}:\d{2})$/); return s.replace("T", " ").slice(0, 16) + (z ? ` (UTC${z[1]})` : ""); };
  const lineOf = x => `[${x.n}] ${when(x.e.local || x.e.date)}\nFrom: ${str(x.e.from)}\nTo: ${str(x.e.to)}${x.e.cc ? `\nCc: ${x.e.cc}` : ""}\nSubject: ${str(x.e.subject)}${x.e.attachments.length ? `\nAttachments: ${x.e.attachments.join(", ")}` : ""}\n${str(x.e.text).replace(/\n{3,}/g, "\n\n").slice(0, SNIPPET)}`;

  function batchMessages(profile, batch) {
    return [
      { role: "system", content: SYSTEM },
      { role: "user", content: `THE CASE\n${profile.summary || "(no details yet)"}\nPeople in the case: ${profile.people.map(p => p.names.join(" / ")).join("; ") || "(none listed)"}\n\nEMAILS (numbered):\n\n${batch.map(lineOf).join("\n\n---\n\n")}\n\nList the emails that relate to the case, by number, each with a one-sentence reason naming what it shows. Use "strong" when it directly shows a fact in the case, "possible" otherwise. If none relates, return an empty list.` }
    ];
  }

  /** The subagent's answer → picks inside this batch */
  function normalizePicks(reply, batch) {
    const ns = new Map(batch.map(x => [x.n, x]));
    const seen = new Set();
    reply = triage().parsed(reply);
    return (reply && Array.isArray(reply.relevant) ? reply.relevant : []).map(r => {
      if (!r || typeof r !== "object") return null;
      const n = Math.round(triage().numberIn(r.n)); const x = ns.get(n);
      if (!x || seen.has(n)) return null;
      seen.add(n);
      return { ...x, reason: str(r.reason).trim().slice(0, 400) || "Relates to the case.", strength: triage().strengthOf(r.strength) };
    }).filter(Boolean);
  }

  /** Why an email may be privileged (a lawyer in it, or privilege wording), before it's added; "" if nothing */
  function privilegeHint(e, counsel = []) {
    const head = `${str(e.from)} ${str(e.to)} ${str(e.cc)}`;
    const text = `${str(e.subject)}\n${str(e.text)}`;
    const reasons = [];
    counsel.forEach(p => {
      const needles = [p.name, ...(p.aliases || []), ...(str(p.contact).match(/[^\s,;<>]+@[^\s,;<>]+/g) || [])].map(s => str(s).trim()).filter(s => s.length >= 4);
      if (needles.some(w => head.toLowerCase().includes(w.toLowerCase()))) reasons.push(`counsel ${p.name}`);
    });
    if (/\besq\.?\b|\battorney at law\b|@[\w.-]*law[\w-]*\.|\blaw (firm|office|group)\b/i.test(head)) reasons.push("a lawyer may be on it");
    privilege().TERMS.filter(t => !t.weak && t.re.test(text)).forEach(t => reasons.push(`“${t.label}”`));
    return [...new Set(reasons)].join(", ");
  }

  /** A file name for the kept email: date and subject */
  function fileName(e) {
    const day = str(e.local || e.date).slice(0, 10) || "undated";
    const subj = baseSubject(e.subject).replace(/[^\w .,'()&-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 70) || "email";
    return `${day} ${subj}.eml`;
  }

  return { messageStarts, isMbox, toEml, threadHeaders, baseSubject, readEmail, keyOf, dedupe, threads, caseProfile, peopleIn, rank, batchesOf, batchMessages, normalizePicks, privilegeHint, fileName, inRange, SCHEMA, BATCH };
});
