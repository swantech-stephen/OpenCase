// Public channels (#1306): channels for a screen anyone can look at, such as a farm stand's counter or a waiting
// room. Their programs are built from the channel board alone (ChannelBoard: posts, prices, hours). boardOnly() drops
// everything else in the matter before a program is built, so no fact, exhibit, name or date from the rest of the
// records can reach a public screen. The channel window and the TV link play the program like any other.
//
// Pure logic with no DOM code, shared by the browser (window.PublicChannels), the server and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./channel-board"));
  else root.PublicChannels = factory(root.ChannelBoard);
})(typeof self !== "undefined" ? self : this, function (Board) {
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const GENRES = [
    { id: "stand", label: "Farm stand", about: "For the counter: what's fresh, the price board, specials, what's coming, and your hours." }
  ];
  const CARD_SECONDS = 10, PRICES_PER_CARD = 8;

  /** The only part of a matter a public channel may read: a copy of its channel board, and nothing else */
  function boardOnly(caseData) {
    const b = caseData && caseData.channelBoard && typeof caseData.channelBoard === "object" ? caseData.channelBoard : {};
    return { channelBoard: JSON.parse(JSON.stringify(b)) };
  }

  const day = (iso, now) => {
    const d = new Date(`${iso}T12:00:00`);
    const days = Math.round((d.getTime() - new Date(`${isoDay(now)}T12:00:00`).getTime()) / 864e5);
    const name = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    return days === 1 ? `Tomorrow, ${name}` : name;
  };
  const postCard = p => ({ heading: p.title || clip(p.text, 80), lines: p.title && p.text ? [p.text] : [], ...(p.image ? { image: p.image } : {}), key: `post:${p.id}` });

  const build = {
    stand(only, now) {
      const b = Board.read(only);
      const segs = [];
      const live = kind => Board.livePosts(only, { now, channel: "stand", kind });
      const open = Board.openNow(only, now);
      const closedToday = b.closures.find(c => c.date === isoDay(now));
      if (b.name || open.set) segs.push({ id: "welcome", title: "Welcome", cards: [{ heading: b.name || "Welcome", key: "welcome",
        lines: [b.tagline, open.set ? open.text : "", closedToday && closedToday.note ? `Closed today: ${closedToday.note}` : ""].filter(Boolean), ...(open.set ? { status: open.open ? "open" : "closed" } : {}) }] });
      const fresh = live("fresh");
      if (fresh.length) segs.push({ id: "fresh", title: "Fresh today", cards: fresh.slice(0, 8).map(postCard) });
      if (b.prices.length) {
        const rows = b.prices.map(p => ({ item: p.item, price: Board.priceText(p), soldOut: !!p.soldOut, note: p.note || "" }));
        const cards = [];
        for (let i = 0; i < rows.length; i += PRICES_PER_CARD) cards.push({ heading: "Prices", lines: [], prices: rows.slice(i, i + PRICES_PER_CARD), key: `prices:${i}` });
        segs.push({ id: "prices", title: "Price board", cards });
      }
      const specials = [...live("special"), ...live("announcement")];
      if (specials.length) segs.push({ id: "specials", title: "Specials and news", cards: specials.slice(0, 8).map(postCard) });
      const coming = Board.comingPosts(only, { now, channel: "stand" });
      if (coming.length) segs.push({ id: "coming", title: "Coming soon", cards: coming.slice(0, 6).map(p => ({ ...postCard(p), lines: [day(p.from, now), p.title ? p.text : ""].filter(Boolean) })) });
      // background photos (#1309): the captioned ones also play as About us cards; all of them sit behind other cards
      const photos = live("background").filter(p => p.image);
      const story = [...live("story"), ...live("tip"), ...photos.filter(p => p.title)];
      if (story.length) segs.push({ id: "story", title: "About us", cards: story.slice(0, 8).map(postCard) });
      const hours = Board.hoursLines(only);
      if (hours.length) segs.push({ id: "hours", title: "Hours", cards: [{ heading: "Hours", lines: [], hours: hours.map(l => { const [d, ...rest] = l.split("  "); return { day: d, time: rest.join("  ") }; }),
        today: Board.DAYS[now.getDay()], key: "hours" }] });
      const upcoming = b.closures.filter(c => c.date > isoDay(now)).slice(0, 2).map(c => `Closed ${day(c.date, now).replace(/^Tomorrow/, "tomorrow")}${c.note ? `: ${c.note}` : ""}`);
      const soldOut = b.prices.filter(p => p.soldOut).map(p => p.item);
      const ticker = [open.set ? open.text : "", ...specials.slice(0, 4).map(p => p.title || clip(p.text, 80)), soldOut.length ? `Sold out: ${soldOut.slice(0, 6).join(", ")}` : "", ...upcoming].filter(Boolean);
      return { title: b.name || "Welcome", segments: segs, ticker, backdrops: photos.slice(0, 6).map(p => p.image) };
    }
  };

  const LEADS = { welcome: "", fresh: "Picked, gathered or made today.", prices: "Today's prices.", specials: "", coming: "What's on its way.", story: "", hours: "When we're open." };
  /** What's read aloud for a card */
  function say(seg, c) {
    if (c.prices) return `${seg.title}. ${c.prices.map(p => `${p.item}, ${p.soldOut ? "sold out" : p.price.replace(" / ", " a ")}`).join(". ")}.`;
    if (c.hours) return `Hours. ${c.hours.map(h => `${h.day}, ${h.time}`).join(". ")}.`;
    return [c.heading, ...(c.lines || [])].filter(Boolean).join(". ").replace(/\.\./g, ".");
  }

  /**
   * The program a public channel plays, in the same shape the case channel's is, from the channel board alone:
   * { seed, made, title, public: true, genre, lang, segments: [{ id, title, lead, cards: [{ heading, lines, say, seconds }] }], ticker }.
   * An unknown genre is null.
   */
  function program(genre, caseData, { now = new Date(), cardSeconds = CARD_SECONDS } = {}) {
    if (!build[genre]) return null;
    const only = boardOnly(caseData);
    const made = build[genre](only, now);
    const secs = Math.max(4, Math.min(60, Number(cardSeconds) || CARD_SECONDS));
    made.segments.forEach(seg => {
      seg.lead = LEADS[seg.id] || "";
      seg.cards.forEach(c => { c.say = say(seg, c); c.seconds = Math.max(5, Math.min(40, Math.round(secs + (c.prices ? c.prices.length : 0) + (c.hours ? 4 : 0) + (c.image ? 2 : 0) + c.say.length / 60))); });
    });
    return { seed: isoDay(now), made: now.toISOString(), title: clip(made.title, 120), public: true, genre, privacy: false, lang: "en", segments: made.segments, ticker: made.ticker,
      ...(made.backdrops && made.backdrops.length ? { backdrops: made.backdrops } : {}) };
  }

  return { GENRES, CARD_SECONDS, PRICES_PER_CARD, boardOnly, program };
});
