// Channel program (#1304): the shape every channel plays, and nothing about where its cards come from. The channel
// window, the TV link, the phone remote, the schedule and the recorder all play a program:
//   { seed, made, title, lang, segments: [{ id, title, lead, cards: [{ heading, lines, say, seconds, … }] }], ticker }
// A module that wants its own channel (the case channel, the farm stand, a waiting room, the kitchen) makes a plain
// list of segments and hands it to make(): it drops what's empty, gives each card what is read aloud and how long it
// stays up, gives each segment its lead-in, and stamps the seed and the time. check() says what's wrong with a
// program before it reaches a screen. playlist(), guide() and recordPlan() are how the players walk one.
//
// Pure logic with no DOM code, shared by the browser (window.ChannelProgram), the TV page, the server and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChannelProgram = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const CARD_SECONDS = 9;

  /** What's read aloud for a plain card: its heading, then its lines */
  function sayOf(seg, card) {
    return [card && card.heading, ...((card && card.lines) || [])].filter(Boolean).join(". ").replace(/\.\./g, ".");
  }

  /**
   * How long a card stays up: the base, a little more for each `extra` second the maker asks for, and more for what
   * is read aloud (one second per `perSecond` characters), kept between min and max.
   */
  function secondsOf(card, { base = CARD_SECONDS, extra = 0, perSecond = 40, min = 5, max = 30 } = {}) {
    const said = str(card && card.say).length;
    return Math.max(min, Math.min(max, Math.round((Number(base) || CARD_SECONDS) + (Number(extra) || 0) + said / perSecond)));
  }

  /**
   * A program from a plain list of segments. parts: { title, segments: [{ id, title, lead?, cards: [...] }], ticker? }
   * and anything else the maker's player reads (backdrops, look, a genre). opts:
   *   now, seed (default: the day), lang, cardSeconds
   *   say(seg, card)      what is read aloud (default: heading and lines); a card's own `say` is kept
   *   lead(seg)           the segment's lead-in (default: its own `lead`, or none)
   *   extra(card, seg)    seconds on top of the base for this card (a price board, a picture)
   *   timing              { perSecond, min, max } for secondsOf; a card's own `seconds` is kept
   * Segments with no id or no cards are left out; a second segment with an id already used is left out too.
   */
  function make(parts, { now = new Date(), seed = "", lang = "en", cardSeconds = CARD_SECONDS, say = sayOf, lead = null, extra = null, timing = {} } = {}) {
    const { title = "", segments = [], ticker = [], ...rest } = parts || {};
    const seen = new Set();
    const segs = [];
    for (const from of Array.isArray(segments) ? segments : []) {
      if (!from || typeof from !== "object") continue;
      const id = str(from.id).trim();
      const cards = (Array.isArray(from.cards) ? from.cards : []).filter(c => c && typeof c === "object");
      if (!id || seen.has(id) || !cards.length) continue;
      seen.add(id);
      const seg = { ...from, id, title: str(from.title) || id, cards };
      seg.lead = str(lead ? lead(seg) : from.lead);
      seg.cards.forEach(c => {
        if (!Array.isArray(c.lines)) c.lines = c.lines == null ? [] : [str(c.lines)];
        if (typeof c.say !== "string") c.say = str(say(seg, c));
        if (!(Number(c.seconds) > 0)) c.seconds = secondsOf(c, { base: cardSeconds, extra: extra ? extra(c, seg) : 0, ...timing });
      });
      segs.push(seg);
    }
    return { seed: str(seed) || isoDay(now), made: now.toISOString(), title: clip(title, 120), lang, ...rest, segments: segs, ticker: (Array.isArray(ticker) ? ticker : []).map(str).filter(Boolean) };
  }

  /** What's wrong with a program, as sentences; an empty list means a player can play it */
  function check(prog) {
    const out = [];
    if (!prog || typeof prog !== "object") return ["It isn't a program."];
    if (!Array.isArray(prog.segments)) return ["It has no list of segments."];
    const seen = new Set();
    prog.segments.forEach((seg, i) => {
      const name = seg && seg.id ? `Segment "${seg.id}"` : `Segment ${i + 1}`;
      if (!seg || typeof seg !== "object") { out.push(`${name} isn't a segment.`); return; }
      if (!str(seg.id)) out.push(`${name} has no id.`);
      else if (seen.has(seg.id)) out.push(`${name} is there twice.`);
      seen.add(seg.id);
      if (!str(seg.title)) out.push(`${name} has no title.`);
      if (typeof seg.lead !== "string") out.push(`${name} has no lead-in (an empty one is fine).`);
      if (!Array.isArray(seg.cards) || !seg.cards.length) { out.push(`${name} has no cards.`); return; }
      seg.cards.forEach((c, n) => {
        const card = `${name}, card ${n + 1}`;
        if (!c || typeof c !== "object") { out.push(`${card} isn't a card.`); return; }
        if (!Array.isArray(c.lines)) out.push(`${card} has no list of lines.`);
        if (typeof c.say !== "string") out.push(`${card} has nothing to read aloud (an empty text is fine).`);
        if (!(Number(c.seconds) > 0)) out.push(`${card} has no time on screen.`);
      });
    });
    if (prog.ticker != null && !Array.isArray(prog.ticker)) out.push("The ticker isn't a list.");
    return out;
  }

  /** The playlist flattened: [{ seg, card, segIndex, cardIndex }], with a title card per segment */
  function playlist(prog) {
    const out = [];
    const segs = (prog && prog.segments) || [];
    // the top of each loop: the lineup, like a channel guide
    if (segs.length > 1) {
      const es = prog.lang === "es";
      const on = es ? "En el canal" : "On the channel";
      out.push({ segIndex: -1, cardIndex: -1, seg: { id: "guide", title: on, lead: es ? "Próximamente en el canal." : "Coming up on the channel.", cards: [] }, card: null, guide: true, say: `${on}: ${segs.map(s => s.title).join(", ")}.`, seconds: 7 });
    }
    (prog && prog.segments || []).forEach((seg, si) => {
      out.push({ segIndex: si, cardIndex: -1, seg, card: null, say: seg.lead, seconds: 4 });
      seg.cards.forEach((card, ci) => out.push({ segIndex: si, cardIndex: ci, seg, card, say: card.say, seconds: card.seconds }));
    });
    return out;
  }

  /** The guide: each segment with when it starts (seconds from the top of the loop) and how long it runs */
  function guide(prog) {
    let t = 0;
    return playlist(prog).reduce((rows, item) => {
      if (item.cardIndex === -1 && item.seg && item.seg.id !== "guide") rows.push({ id: item.seg.id, title: item.seg.title, starts: t, seconds: 0 });
      if (rows.length && item.seg && item.seg.id !== "guide") rows[rows.length - 1].seconds += item.seconds;
      t += item.seconds;
      return rows;
    }, []);
  }

  /**
   * Record a loop (#1265): what goes into the video and for how long. One pass of the playlist with no Just in copies;
   * cards play a little faster than on the TV, title cards are short, and the whole thing stops at maxSeconds.
   */
  function recordPlan(list, { cardSeconds = 6, titleSeconds = 3, guideSeconds = 5, maxSeconds = 900 } = {}) {
    const out = [];
    let total = 0;
    for (const item of list || []) {
      if (!item || item.justIn || item.kept) continue;
      const seconds = item.guide ? guideSeconds : item.card ? Math.min(cardSeconds, Math.max(3, item.seconds || cardSeconds)) : titleSeconds;
      if (total + seconds > maxSeconds) break;
      out.push({ item, seconds, at: total });
      total += seconds;
    }
    return { frames: out, seconds: total };
  }

  /** Breaks text into lines no wider than max, measured by measure(text) (a canvas's measureText in the window) */
  function wrapLines(text, max, measure, limit = 6) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && measure(next) > max) { lines.push(line); line = w; } else line = next;
      if (lines.length >= limit) break;
    }
    if (line && lines.length < limit) lines.push(line);
    if (lines.length === limit && words.join(" ").length > lines.join(" ").length) {
      let last = lines[limit - 1];
      while (last && measure(`${last}…`) > max) last = last.slice(0, -1);
      lines[limit - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  }

  return { CARD_SECONDS, sayOf, secondsOf, make, check, playlist, guide, recordPlan, wrapLines };
});
