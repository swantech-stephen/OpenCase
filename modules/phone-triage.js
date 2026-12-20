// "Search a phone": decides which texts and photos from a phone matter to the case. Pure logic shared with the
// tests (no DOM). The case's people (and their aliases and phone numbers), its date range and its key words pick
// the likely threads and photos first; then each batch goes to a subagent, which names the relevant message
// ranges or photos with a reason. Nothing is added to the case here: the person ticks what to add.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PhoneTriage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const isNode = typeof module === "object" && module.exports;
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);
  // Small models write JSON as text, numbers as "Message 12", flags as "yes" and "Strong" in capitals
  const parsed = reply => { if (typeof reply !== "string") return reply; try { return JSON.parse(reply); } catch { return browser().jsonIn(reply); } };
  const numberIn = v => { const n = Number(v); if (Number.isFinite(n)) return n; const m = /\d+/.exec(str(v)); return m ? Number(m[0]) : NaN; };
  const yes = v => (typeof v === "boolean" ? v : /^\s*(?:true|yes|y|relevant|related)\b/i.test(str(v)));
  const strengthOf = v => (/^\s*strong/i.test(str(v)) ? "strong" : "possible");
  const norm = s => str(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9@.+ ]+/g, " ").replace(/\s+/g, " ").trim();
  const digits = s => { const d = str(s).replace(/[^\d]/g, ""); return d.length >= 10 ? d.slice(-10) : ""; };
  const STOP = new Set("the a an and or of to in on at for with from by is was were be been are that this it its as not no yes he she they them his her their our we you your i me my mr mrs ms dr did does do had has have will would could should may might shall plaintiff defendant court case count claim party parties said any all such which who whom what when where there here into than then also other upon about after before under over more most some each only same so very can just between".split(" "));
  const BATCH = 60;          // messages per subagent
  const IMAGES_PER_CALL = 4; // photos per vision request
  const MARGIN_DAYS = 45;    // the date range reaches this far either side of the case's events

  const dayOf = at => str(at).slice(0, 10);
  const shiftDay = (day, n) => { const d = new Date(`${day}T00:00:00Z`); if (isNaN(d)) return ""; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const isoDay = v => { const s = str(v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const d = new Date(s); return isNaN(d) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  function aliasParts(raw) {
    // "John Smith a/k/a "Smitty", J-Man" → ["John Smith", "Smitty", "J-Man"]
    // A quoted nickname is an alias, even in the middle of a name ('John "Johnny" Smith')
    const quoted = [];
    let rest = str(raw).replace(/["“”]([^"“”]{2,})["“”]/g, (_, q) => { quoted.push(q.trim()); return " "; });
    rest = rest.replace(/\b([adf])\.\s?([kb])\.\s?a\b\.?/gi, (_, x, y) => ` ${x}/${y}/a `);
    const parts = rest.split(/\b(?:a\/?k\/?a|aka|also known as|d\/b\/a|f\/k\/a)\b|[,;"“”]/i)
      // "and" / "&" join two people ("Ann Lee and Bo Lee"), not a business name ("Smith and Wesson LLC")
      .flatMap(part => { const sides = part.split(/\s(?:and|&)\s/i); return sides.length > 1 && sides.every(x => x.trim().split(/\s+/).length >= 2) ? sides : [part]; })
      .map(x => x.replace(/\s+/g, " ").trim());
    return [...parts, ...quoted].filter(x => x.length >= 2);
  }

  /** What a phone search looks for: people (names, aliases, numbers), the date range and key words */
  function caseProfile(caseData, opts = {}) {
    const cd = caseData || {};
    const info = cd.caseInfo || {};
    const people = [];
    const addPerson = (name, extra = {}) => {
      const names = [...new Set([name, ...(extra.aliases || [])].flatMap(aliasParts).map(str).filter(n => n.length >= 2))];
      if (!names.length) return;
      const phones = [...new Set(str(extra.contact).match(/\+?\d[\d\s().-]{8,}\d/g) || [])].map(digits).filter(Boolean);
      people.push({ name: names[0], names, phones, role: extra.role || "" });
    };
    aliasParts(info.plaintiff).length && addPerson(info.plaintiff, { role: "plaintiff" });
    aliasParts(info.defendant).length && addPerson(info.defendant, { role: "defendant" });
    (cd.people || []).filter(p => p && !p.proposed).forEach(p => addPerson(p.name, p));
    // Words: what the case is about (claims, facts and events)
    const texts = [
      ...(cd.counts || []).map(c => `${str(c.title || c.name)} ${str(c.elements || c.description)}`),
      ...(cd.timeline || []).map(e => str(e.event || e.description)),
      ...(cd.facts || []).map(f => str(f.text || f.fact || f))
    ];
    const freq = new Map();
    texts.forEach(t => norm(t).split(" ").forEach(w => { if (w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)) freq.set(w, (freq.get(w) || 0) + 1); }));
    const keywords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w]) => w).concat((opts.keywords || []).map(norm)).filter(Boolean);
    // Dates: the case's events, widened a little
    const days = (cd.timeline || []).map(e => isoDay(e.date)).filter(Boolean).sort();
    const from = opts.from || (days.length ? shiftDay(days[0], -MARGIN_DAYS) : "");
    const to = opts.to || (days.length ? shiftDay(days[days.length - 1], MARGIN_DAYS) : "");
    const summary = [
      info.plaintiff || info.defendant ? `Plaintiff: ${str(info.plaintiff) || "?"}. Defendant: ${str(info.defendant) || "?"}.` : "",
      (cd.counts || []).length ? `Claims: ${(cd.counts || []).map(c => str(c.title || c.name)).filter(Boolean).slice(0, 12).join("; ")}.` : "",
      (cd.timeline || []).length ? `Key events:\n${(cd.timeline || []).slice(0, 40).map(e => `- ${str(e.date)} ${str(e.event || e.description).slice(0, 200)}`).join("\n")}` : ""
    ].filter(Boolean).join("\n");
    return { people, keywords, from, to, summary, me: str(opts.me) || "Me" };
  }

  const inRange = (profile, at) => { const d = dayOf(at); if (!d) return true; return (!profile.from || d >= profile.from) && (!profile.to || d <= profile.to); };

  // The case's people other than the phone's owner (who is in every conversation)
  const others = profile => profile.people.filter(p => !p.names.some(n => norm(n) === norm(profile.me)));

  function personOf(profile, conv) {
    const hay = [conv.title, ...(conv.participants || []), ...(conv.handles || [])];
    const hayNorm = ` ${norm(hay.join(" "))} `;
    const hayDigits = hay.map(digits).filter(Boolean);
    return others(profile).filter(p => p.names.some(n => { const w = norm(n); return w.length >= 3 && hayNorm.includes(` ${w} `); }) || p.phones.some(ph => hayDigits.includes(ph)));
  }

  /** Threads worth a subagent's time, likeliest first, each with why it was picked */
  function rankThreads(profile, conversations, { all = false } = {}) {
    return (conversations || []).map(conv => {
      const msgs = (conv.messages || []).map((m, i) => ({ ...m, index: i })).filter(m => inRange(profile, m.at));
      const who = personOf(profile, conv);
      let hits = 0;
      const kw = new Set(profile.keywords);
      const nameWords = others(profile).flatMap(p => p.names.map(norm)).filter(n => n.length >= 3);
      msgs.forEach(m => { const t = ` ${norm(m.text)} `; if (nameWords.some(n => t.includes(` ${n} `))) hits += 3; norm(m.text).split(" ").forEach(w => { if (kw.has(w)) hits++; }); });
      const score = who.length * 50 + hits + Math.min(msgs.length, 200) / 50;
      const why = [who.length ? `with ${who.map(p => p.name).join(", ")}` : "", hits ? `${hits} mention${hits === 1 ? "" : "s"} of the case's people or words` : ""].filter(Boolean).join("; ");
      return { id: conv.id, title: conv.title, messages: msgs.length, total: (conv.messages || []).length, score, why, first: msgs[0] ? msgs[0].at : "", last: msgs.length ? msgs[msgs.length - 1].at : "", picked: Boolean(who.length || hits >= 2) };
    }).filter(t => t.messages && (all || t.picked)).sort((a, b) => b.score - a.score);
  }

  /** The in-range messages of a thread cut into subagent-sized batches */
  function batchesOf(profile, conv, size = BATCH) {
    const msgs = (conv.messages || []).map((m, i) => ({ ...m, index: i })).filter(m => inRange(profile, m.at));
    const out = [];
    for (let i = 0; i < msgs.length; i += size) out.push(msgs.slice(i, i + size));
    return out;
  }

  const lineOf = m => `[${m.index + 1}] ${str(m.at).replace("T", " ").slice(0, 16)} ${str(m.sender)}: ${str(m.text).replace(/\s+/g, " ").slice(0, 600)}${(m.attachments || []).length ? ` [attached: ${(m.attachments || []).join(", ")}]` : ""}`;

  const RANGE_SCHEMA = {
    type: "json_schema",
    json_schema: { name: "phone_messages", strict: true, schema: {
      type: "object", additionalProperties: false, required: ["relevant"],
      properties: { relevant: { type: "array", items: { type: "object", additionalProperties: false, required: ["from", "to", "reason", "strength"],
        properties: { from: { type: "integer" }, to: { type: "integer" }, reason: { type: "string" }, strength: { type: "string", enum: ["strong", "possible"] } } } } }
    } }
  };

  const SYSTEM = "You help a person organize their own phone records for their court case. You do not give legal advice. You only point out which items relate to the case, so the person can decide what to keep as evidence. Be inclusive of anything that could matter (admissions, threats, promises, payments, dates, locations, agreements, apologies, denials, or anything about the case's people or events), but skip small talk that has nothing to do with the case.";

  function messageBatchMessages(profile, conv, batch) {
    return [
      { role: "system", content: SYSTEM },
      { role: "user", content: `THE CASE\n${profile.summary || "(no details yet)"}\nPeople in the case: ${profile.people.map(p => p.names.join(" / ")).join("; ") || "(none listed)"}\nThe phone's owner appears as "${profile.me}".\n\nCONVERSATION: ${str(conv.title)}\nMessages (numbered):\n${batch.map(lineOf).join("\n")}\n\nList the runs of messages that relate to the case, by their numbers (from and to, inclusive; one message is from = to). Keep each run tight around what matters, with enough around it to make sense. Give a one-sentence reason naming what it shows. Use "strong" when it directly shows a fact in the case, "possible" otherwise. If nothing relates, return an empty list.` }
    ];
  }

  /** The subagent's answer → ranges inside this batch (1-based message numbers in the whole thread) */
  function normalizeRanges(reply, batch) {
    const first = batch.length ? batch[0].index + 1 : 0, last = batch.length ? batch[batch.length - 1].index + 1 : 0;
    reply = parsed(reply);
    const list = reply && Array.isArray(reply.relevant) ? reply.relevant : [];
    return list.map(r => {
      if (!r || typeof r !== "object") return null;
      let from = Math.round(numberIn(r.from)), to = Math.round(numberIn(r.to));
      if (!Number.isFinite(from)) return null;
      if (!Number.isFinite(to) || to < from) to = from;
      from = Math.max(first, from); to = Math.min(last, to);
      if (from > last || to < first || from > to) return null;
      return { from, to, reason: str(r.reason).trim().slice(0, 400) || "Relates to the case.", strength: strengthOf(r.strength) };
    }).filter(Boolean);
  }

  /** Overlapping or touching ranges joined (reasons kept) */
  function mergeRanges(ranges) {
    const s = [...ranges].sort((a, b) => a.from - b.from);
    const out = [];
    for (const r of s) {
      const prev = out[out.length - 1];
      if (prev && r.from <= prev.to + 1) {
        prev.to = Math.max(prev.to, r.to);
        if (!prev.reason.includes(r.reason)) prev.reason = `${prev.reason} ${r.reason}`.slice(0, 800);
        if (r.strength === "strong") prev.strength = "strong";
      } else out.push({ ...r });
    }
    return out;
  }

  const IMAGE_TYPES = /^image\/(jpeg|png|gif|webp|heic|heif)$/;
  /** Photos worth looking at (images in the date range), and the other files in range (listed for the person, no AI) */
  function pickMedia(profile, media, { all = false } = {}) {
    const inR = (media || []).filter(m => all || inRange(profile, m.at));
    return { images: inR.filter(m => IMAGE_TYPES.test(str(m.type))), others: inR.filter(m => !IMAGE_TYPES.test(str(m.type))) };
  }

  const IMAGE_SCHEMA = {
    type: "json_schema",
    json_schema: { name: "phone_photos", strict: true, schema: {
      type: "object", additionalProperties: false, required: ["photos"],
      properties: { photos: { type: "array", items: { type: "object", additionalProperties: false, required: ["number", "relevant", "reason", "strength"],
        properties: { number: { type: "integer" }, relevant: { type: "boolean" }, reason: { type: "string" }, strength: { type: "string", enum: ["strong", "possible"] } } } } }
    } }
  };

  /** One vision request for a few photos; `images` is [{name, at, source, dataUrl}] */
  function imageMessages(profile, images) {
    const content = [{ type: "text", text: `THE CASE\n${profile.summary || "(no details yet)"}\nPeople in the case: ${profile.people.map(p => p.names.join(" / ")).join("; ") || "(none listed)"}\n\nBelow are ${images.length} photo(s) from the person's phone, numbered. For each, say whether it relates to the case: screenshots of messages, posts or payments; documents, receipts or letters; damage, injuries, property or places in the case; the case's people. Give a one-sentence reason describing what it shows. Use "strong" when it directly shows a fact in the case, "possible" otherwise.` }];
    images.forEach((m, i) => {
      content.push({ type: "text", text: `Photo ${i + 1}: ${str(m.name)}, taken ${str(m.at).replace("T", " ").slice(0, 16) || "(date unknown)"} (${str(m.source)})` });
      content.push({ type: "image_url", image_url: { url: m.dataUrl } });
    });
    return [{ role: "system", content: SYSTEM }, { role: "user", content }];
  }

  function normalizePhotos(reply, images) {
    reply = parsed(reply);
    const list = reply && Array.isArray(reply.photos) ? reply.photos : [];
    const out = [];
    list.forEach(p => {
      if (!p || typeof p !== "object") return;
      const n = Math.round(numberIn(p.number));
      if (!(n >= 1 && n <= images.length) || !yes(p.relevant)) return;
      if (out.some(o => o.id === images[n - 1].id)) return;
      out.push({ id: images[n - 1].id, reason: str(p.reason).trim().slice(0, 400) || "Relates to the case.", strength: strengthOf(p.strength) });
    });
    return out;
  }

  const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

  /** A thread cut to the chosen range, ready for MessageImport-style exhibits */
  function sliceConversation(conv, from, to, pad = 0) {
    const a = Math.max(1, from - pad), b = Math.min((conv.messages || []).length, to + pad);
    return { ...conv, title: `${str(conv.title)} (messages ${a}–${b})`, messages: (conv.messages || []).slice(a - 1, b) };
  }

  /** A custody note for an item taken from a phone */
  function custodyNote(source, item) {
    const where = source.kind === "phoneapp" ? `phone itself, sent by the Phone sweep app${source.date ? ` (it arrived ${str(source.date).slice(0, 16).replace("T", " ")})` : ""}` : source.kind === "iphone" ? `iPhone backup of "${str(source.name)}"${source.date ? ` made ${str(source.date).slice(0, 10)}` : ""}` : `Android phone ${str(source.name || source.serial)} over USB (adb)`;
    return `Taken from the ${where}${item.path ? `, file ${str(item.path)}` : ""}, by SuperSuit "Search a phone" on ${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.`;
  }

  return { parsed, numberIn, strengthOf, caseProfile, rankThreads, batchesOf, messageBatchMessages, normalizeRanges, mergeRanges, pickMedia, imageMessages, normalizePhotos, chunk, sliceConversation, custodyNote, aliasParts, inRange, RANGE_SCHEMA, IMAGE_SCHEMA, BATCH, IMAGES_PER_CALL };
});
