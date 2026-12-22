// Public channels (#1306): channels for a screen anyone can look at, such as a farm stand's counter or a waiting
// room. Their programs are built from the channel board alone (ChannelBoard: posts, prices, hours). boardOnly() drops
// everything else in the matter before a program is built, so no fact, exhibit, name or date from the rest of the
// records can reach a public screen. The channel window and the TV link play the program like any other.
//
// Pure logic with no DOM code, shared by the browser (window.PublicChannels), the server and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./channel-board"), require("./channel-program"));
  else root.PublicChannels = factory(root.ChannelBoard, root.ChannelProgram);
})(typeof self !== "undefined" ? self : this, function (Board, Program) {
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const GENRES = [
    { id: "stand", label: "Farm stand", about: "For the counter: what's fresh, the price board, specials, what's coming, and your hours." },
    { id: "waiting", label: "Waiting room", about: "For a shop, office or clinic: a welcome, services and prices, news, tips you wrote, your work, and your hours." },
    // Home (#1307) is for the household's own screen, not the public: it also reads Dates and renewals
    { id: "home", label: "Home", household: true, about: "For the kitchen: notes and chores you posted, what's due soon from Dates and renewals, and your photos." }
  ];
  const CARD_SECONDS = 10, PRICES_PER_CARD = 8;

  /** The only part of a matter a public channel may read: a copy of its channel board, and nothing else */
  function boardOnly(caseData) {
    const b = caseData && caseData.channelBoard && typeof caseData.channelBoard === "object" ? caseData.channelBoard : {};
    // the board's history, waiting suggestions and passed-over pictures are the owner's, not the screen's
    const { log, suggestions, dismissed, ...shown } = b;
    return { channelBoard: JSON.parse(JSON.stringify(shown)) };
  }
  /** What the Home channel may read: the board, and each open renewal's name and date (no numbers, notes or papers) */
  function homeOnly(caseData) {
    const rows = caseData && Array.isArray(caseData.renewals) ? caseData.renewals : [];
    return { ...boardOnly(caseData), due: rows.filter(r => r && r.title && !r.done && /^\d{4}-\d{2}-\d{2}$/.test(str(r.due))).map(r => ({ title: clip(r.title, 80), due: r.due })) };
  }

  const day = (iso, now) => {
    const d = new Date(`${iso}T12:00:00`);
    const days = Math.round((d.getTime() - new Date(`${isoDay(now)}T12:00:00`).getTime()) / 864e5);
    const name = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    return days === 1 ? `Tomorrow, ${name}` : name;
  };
  /** The Scan card (#1323): the link's label, where it goes, and the code's squares */
  const scanSeg = b => (b.link ? { id: "scan", title: "Scan", cards: [{ heading: b.link.label, lines: [b.link.url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[/?#].*$/, "")], qr: b.link.qr, key: "scan" }] } : null);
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
      if (scanSeg(b)) segs.push(scanSeg(b));
      const hours = Board.hoursLines(only);
      if (hours.length) segs.push({ id: "hours", title: "Hours", cards: [{ heading: "Hours", lines: [], hours: hours.map(l => { const [d, ...rest] = l.split("  "); return { day: d, time: rest.join("  ") }; }),
        today: Board.DAYS[now.getDay()], key: "hours" }] });
      const upcoming = b.closures.filter(c => c.date > isoDay(now)).slice(0, 2).map(c => `Closed ${day(c.date, now).replace(/^Tomorrow/, "tomorrow")}${c.note ? `: ${c.note}` : ""}`);
      const soldOut = b.prices.filter(p => p.soldOut).map(p => p.item);
      const ticker = [open.set ? open.text : "", ...specials.slice(0, 4).map(p => p.title || clip(p.text, 80)), soldOut.length ? `Sold out: ${soldOut.slice(0, 6).join(", ")}` : "", ...upcoming].filter(Boolean);
      return { title: b.name || "Welcome", segments: segs, ticker, backdrops: photos.slice(0, 6).map(p => p.image) };
    }
  };

  // Waiting room (#1307): the same board, arranged for people sitting a while
  build.waiting = function waiting(only, now) {
    const b = Board.read(only);
    const segs = [];
    const live = kind => Board.livePosts(only, { now, channel: "waiting", kind });
    const open = Board.openNow(only, now);
    segs.push({ id: "welcome", title: "Welcome", cards: [{ heading: b.name ? `Welcome to ${b.name}` : "Welcome", key: "welcome",
      lines: [b.tagline, "We'll be right with you.", open.set ? open.text : ""].filter(Boolean), ...(open.set ? { status: open.open ? "open" : "closed" } : {}) }] });
    const news = [...live("announcement"), ...live("special"), ...live("fresh")];
    if (news.length) segs.push({ id: "specials", title: "News", cards: news.slice(0, 8).map(postCard) });
    if (b.prices.length) {
      const rows = b.prices.map(p => ({ item: p.item, price: Board.priceText(p), soldOut: !!p.soldOut, note: p.note || "" }));
      const cards = [];
      for (let i = 0; i < rows.length; i += PRICES_PER_CARD) cards.push({ heading: "Services and prices", lines: [], prices: rows.slice(i, i + PRICES_PER_CARD), key: `prices:${i}` });
      segs.push({ id: "prices", title: "Services and prices", cards });
    }
    const tips = live("tip");
    if (tips.length) segs.push({ id: "tips", title: "Did you know", cards: tips.slice(0, 8).map(postCard) });
    const photos = live("background").filter(p => p.image);
    const work = [...live("story"), ...photos.filter(p => p.title)];
    if (work.length) segs.push({ id: "story", title: "About us", cards: work.slice(0, 8).map(postCard) });
    const coming = Board.comingPosts(only, { now, channel: "waiting" });
    if (coming.length) segs.push({ id: "coming", title: "Coming soon", cards: coming.slice(0, 6).map(p => ({ ...postCard(p), lines: [day(p.from, now), p.title ? p.text : ""].filter(Boolean) })) });
    if (scanSeg(b)) segs.push(scanSeg(b));
    const hours = Board.hoursLines(only);
    if (hours.length) segs.push({ id: "hours", title: "Hours", cards: [{ heading: "Hours", lines: [], hours: hours.map(l => { const [d, ...rest] = l.split("  "); return { day: d, time: rest.join("  ") }; }),
      today: Board.DAYS[now.getDay()], key: "hours" }] });
    const upcoming = b.closures.filter(c => c.date > isoDay(now)).slice(0, 2).map(c => `Closed ${day(c.date, now).replace(/^Tomorrow/, "tomorrow")}${c.note ? `: ${c.note}` : ""}`);
    return { title: b.name || "Welcome", segments: segs, ticker: [...news.slice(0, 4).map(p => p.title || clip(p.text, 80)), ...upcoming].filter(Boolean), backdrops: photos.slice(0, 6).map(p => p.image) };
  };

  // Home (#1307): the household's own screen
  build.home = function home(only, now) {
    const b = Board.read(only);
    const segs = [];
    const today = isoDay(now);
    const live = kind => Board.livePosts(only, { now, channel: "home", kind });
    const photos = live("background").filter(p => p.image);
    segs.push({ id: "welcome", title: "Today", cards: [{ heading: now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), lines: [b.name].filter(Boolean), clock: true, key: "today" }] });
    const notes = ["announcement", "special", "fresh", "tip", "story"].flatMap(live);
    if (notes.length) segs.push({ id: "specials", title: "On the board", cards: notes.slice(0, 10).map(postCard) });
    const limit = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30, 12));
    const due = (only.due || []).filter(r => r.due <= limit).sort((x, y) => x.due.localeCompare(y.due)).slice(0, 8);
    if (due.length) segs.push({ id: "due", title: "Due soon", cards: due.map((r, i) => {
      const days = Math.round((new Date(`${r.due}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 864e5);
      return { heading: r.title, key: `due:${i}:${r.due}`, lines: [days < 0 ? `Was due ${day(r.due, now)}` : days === 0 ? "Due today" : `Due ${day(r.due, now).replace(/^Tomorrow/, "tomorrow")}`, days > 1 ? `In ${days} days` : ""].filter(Boolean) };
    }) });
    const coming = Board.comingPosts(only, { now, channel: "home" });
    if (coming.length) segs.push({ id: "coming", title: "Coming up", cards: coming.slice(0, 6).map(p => ({ ...postCard(p), lines: [day(p.from, now), p.title ? p.text : ""].filter(Boolean) })) });
    const shown = photos.filter(p => p.title);
    if (shown.length) segs.push({ id: "story", title: "Photos", cards: shown.slice(0, 8).map(postCard) });
    return { title: b.name || "Home", segments: segs, ticker: due.filter(r => r.due <= isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 12))).map(r => `${r.title}: ${r.due === today ? "today" : day(r.due, now)}`),
      backdrops: photos.slice(0, 6).map(p => p.image) };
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
    const genreOf = GENRES.find(g => g.id === genre);
    // Home reads a little more (renewal names and dates), and only when it's given the matter itself
    const only = genreOf.household ? homeOnly(caseData) : boardOnly(caseData);
    const made = build[genre](only, now);
    const secs = Math.max(4, Math.min(60, Number(cardSeconds) || CARD_SECONDS));
    // The shape, the timing and the stamp are the shared program's (channel-program.js); the cards are the board's
    return Program.make({
      title: made.title, segments: made.segments, ticker: made.ticker, public: true, ...(genreOf.household ? { household: true } : {}), genre, privacy: false,
      ...(made.backdrops && made.backdrops.length ? { backdrops: made.backdrops } : {}), look: Board.lookOf(only)
    }, {
      now, lang: "en", cardSeconds: secs, say, lead: seg => LEADS[seg.id] || "",
      extra: c => (c.prices ? c.prices.length : 0) + (c.hours ? 4 : 0) + (c.image ? 2 : 0), timing: { perSecond: 60, max: 40 }
    });
  }

  return { GENRES, CARD_SECONDS, PRICES_PER_CARD, boardOnly, homeOnly, program };
});
