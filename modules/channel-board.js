// Channel board (#1305): what's fine for anyone to see on a screen. Posts (an announcement, a special, what's fresh,
// a bit of the story, a tip), a price list and opening hours, kept apart from everything else in the matter. Public
// channels (the farm stand's counter screen, a waiting room) read only this; nothing else can reach them.
//
//   caseData.channelBoard = { name, tagline,
//     posts:  [{ id: BP1, kind, title, text, image (a small data: picture), from, until (YYYY-MM-DD or ""), channels: [...] }],
//     prices: [{ id: BR1, item, price (cents), unit, soldOut, note }],
//     hours:  [{ day: 0-6 (Sunday is 0), open: "08:00", close: "17:00" }],   // a day not listed is closed
//     closures: [{ date: YYYY-MM-DD, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.ChannelBoard), the server and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChannelBoard = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const KINDS = [
    { id: "announcement", label: "Announcement" },
    { id: "special", label: "Special" },
    { id: "fresh", label: "Fresh today" },
    { id: "story", label: "About us" },
    { id: "tip", label: "Tip" },
    { id: "background", label: "Background photo" }
  ];
  /** The public channels a post can play on */
  const CHANNELS = [
    { id: "stand", label: "Farm stand" },
    { id: "waiting", label: "Waiting room" },
    { id: "home", label: "Home" }
  ];
  /**
   * Looks (#1313): how a public channel is dressed. Newsroom is the case channel's own dark look; the others give
   * their colours here so the screen can apply them and a test can check the text stays readable.
   */
  const LOOKS = [
    { id: "newsroom", label: "Newsroom (dark)", bg: "#0e1116", text: "#eef1f5", muted: "#aab3c0", panel: "#171c24", line: "#232a35", accent: "#7fb2ff" },
    { id: "chalkboard", label: "Chalkboard", bg: "#1d2b25", text: "#f4efe1", muted: "#b9c4b5", panel: "#26372f", line: "#34493f", accent: "#f2c14e" },
    { id: "daylight", label: "Daylight", bg: "#f7f3e8", text: "#1f2a24", muted: "#55625a", panel: "#ffffff", line: "#d9d2c0", accent: "#2f6b3f" },
    { id: "market", label: "Market", bg: "#2a1d14", text: "#fbefdc", muted: "#cdb9a0", panel: "#3a2a1e", line: "#4d3a2b", accent: "#ff9f5a" }
  ];
  const lum = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0); };
  /** WCAG contrast of two #rrggbb colours */
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  /** The look a board asks for, with its accent: the owner's colour if it reads on that look (3:1), else the look's own */
  function lookOf(caseData) {
    const b = read(caseData);
    const look = LOOKS.find(l => l.id === b.look) || LOOKS[0];
    const own = /^#[0-9a-f]{6}$/i.test(str(b.accent)) ? b.accent.toLowerCase() : "";
    return { ...look, accent: own && contrast(own, look.bg) >= 3 ? own : look.accent, ...(cleanImage(b.logo) && b.logo.length <= 200000 ? { logo: b.logo } : {}) };
  }

  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MAX_POSTS = 200, MAX_PRICES = 300, MAX_IMAGE = 600000;

  function state(caseData) {
    const b = caseData.channelBoard && typeof caseData.channelBoard === "object" && !Array.isArray(caseData.channelBoard) ? caseData.channelBoard : {};
    for (const k of ["posts", "prices", "hours", "closures", "suggestions", "dismissed"]) if (!Array.isArray(b[k])) b[k] = [];
    // the AI's picks go straight on the screen unless the person turned that off (#1309)
    b.auto = b.auto !== false;
    b.name = clip(b.name, 80); b.tagline = clip(b.tagline, 120);
    if (b.look != null && !LOOKS.some(l => l.id === b.look)) delete b.look;
    if (b.accent != null && !/^#[0-9a-f]{6}$/i.test(str(b.accent))) delete b.accent;
    if (b.logo != null && !(cleanImage(b.logo) && b.logo.length <= 200000)) delete b.logo;
    if (b.link != null && !cleanLink(b.link)) delete b.link;
    caseData.channelBoard = b;
    return b;
  }
  /** The board without changing the matter (for reading on the server) */
  const read = caseData => state({ channelBoard: caseData && caseData.channelBoard ? JSON.parse(JSON.stringify(caseData.channelBoard)) : {} });
  const nextId = (list, prefix) => `${prefix}${list.reduce((n, x) => Math.max(n, Number(str(x && x.id).slice(prefix.length)) || 0), 0) + 1}`;

  /** A picture a post may keep: a small data: image, or "" */
  const cleanImage = v => { const s = str(v); return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= MAX_IMAGE ? s : ""; };

  /**
   * The Scan card (#1323): a web link people scan from the screen, { url, label, qr }. qr is the code's squares as
   * "<size>:<rows of 0 and 1>", made once in the Channel board window, so the screen needs no library to draw it.
   */
  const webUrl = url => { if (!/^https?:\/\/[^\s<>"']{3,300}$/i.test(url)) return false; try { return /^https?:$/.test(new URL(url).protocol); } catch { return false; } };
  function cleanLink(v) {
    const l = v && typeof v === "object" ? v : {};
    const url = str(l.url).trim();
    if (!webUrl(url)) return null;
    const m = /^(\d{2,3}):([01]+)$/.exec(str(l.qr));
    const n = m ? Number(m[1]) : 0;
    if (!m || n < 21 || n > 177 || m[2].length !== n * n) return null;
    return { url, label: clip(l.label, 60) || "Scan me", qr: l.qr };
  }
  /** Sets the Scan card: { url, label, qr }; an empty url takes it off */
  function setLink(caseData, fields) {
    const b = state(caseData);
    const f = fields && typeof fields === "object" ? fields : {};
    if (!str(f.url).trim()) { if (b.link) { note(b, "link", "Scan card", "Taken off"); delete b.link; } return { ok: true, removed: true }; }
    const url = /^[a-z][a-z0-9+.-]*:/i.test(str(f.url).trim()) ? str(f.url).trim() : `https://${str(f.url).trim()}`;
    if (!/^https?:\/\//i.test(url)) return { error: "The link has to be a web address (https://…)." };
    if (!webUrl(url)) return { error: "That doesn't look like a web address." };
    const link = cleanLink({ ...f, url });
    if (!link) return { error: "The code couldn't be made. Check the address and try again." };
    b.link = link;
    note(b, "link", link.label, link.url);
    return { link };
  }
  /** The address a link would be kept under (https:// added when left off), for making its code */
  const linkUrl = v => { const s = str(v).trim(); return !s ? "" : /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`; };

  function cleanPost(fields) {
    const f = fields && typeof fields === "object" ? fields : {};
    const title = clip(f.title, 80), text = clip(f.text, 400);
    if (!title && !text && !(f.kind === "background" && cleanImage(f.image))) return { error: "Write a title or a line of text." };
    const from = ISO.test(str(f.from)) ? f.from : "", until = ISO.test(str(f.until)) ? f.until : "";
    if (from && until && until < from) return { error: "The last day is before the first day." };
    const ids = new Set(CHANNELS.map(c => c.id));
    const channels = Array.isArray(f.channels) ? [...new Set(f.channels.map(str).filter(c => ids.has(c)))] : [];
    if (f.image && !cleanImage(f.image)) return { error: "That picture is too big or isn't a picture. Try a smaller one." };
    return { post: { kind: KINDS.some(k => k.id === f.kind) ? f.kind : "announcement", title, text, image: cleanImage(f.image), from, until,
      channels: channels.length ? channels : CHANNELS.filter(c => c.id !== "home").map(c => c.id),
      ...(f.by === "ai" ? { by: "ai" } : {}), ...(f.src ? { src: clip(f.src, 120) } : {}) } };
  }
  /**
   * History (#1317): a dated line for each change to what the board offers, newest last, MAX_LOG at most:
   * { at (ISO time), what: "post" | "post-removed" | "price" | "sold-out" | "back-in" | "price-removed" | "hours" | "closed-day",
   *   item, detail, by: "you" | "phone" | "agent" | "ai" }. It never leaves the matter (boardOnly drops it).
   */
  const MAX_LOG = 2000;
  let actor = "you", clockNow = null;
  /** Runs fn with history lines marked as made by `by` ("phone", "agent", "ai") */
  function as(by, fn) { const was = actor; actor = by; try { return fn(); } finally { actor = was; } }
  /** For tests: a fixed time for history lines (null goes back to the clock) */
  function setClock(d) { clockNow = d || null; }
  function note(b, what, item, detail) {
    if (!Array.isArray(b.log)) b.log = [];
    b.log.push({ at: (clockNow || new Date()).toISOString(), what, item: clip(item, 80), detail: clip(detail, 160), by: actor });
    if (b.log.length > MAX_LOG) b.log = b.log.slice(-MAX_LOG);
  }
  const WHAT = { post: "Posted", "post-removed": "Post removed", price: "Price", "sold-out": "Sold out", "back-in": "Back in", "price-removed": "Taken off the list", hours: "Hours", "closed-day": "Closed day", link: "Scan card" };
  const BY = { you: "On the computer", phone: "From the phone", agent: "By the assistant", ai: "Picked by the AI" };
  /** The history, newest first; item narrows it to one item or post title */
  function history(caseData, { item = "" } = {}) {
    const log = caseData && caseData.channelBoard && Array.isArray(caseData.channelBoard.log) ? caseData.channelBoard.log : [];
    const want = str(item).trim().toLowerCase();
    return log.filter(e => e && e.at && WHAT[e.what] && (!want || str(e.item).toLowerCase() === want)).slice().reverse()
      .map(e => ({ at: e.at, what: e.what, label: WHAT[e.what], item: str(e.item), detail: str(e.detail), by: BY[e.by] ? e.by : "you", byLabel: BY[e.by] || BY.you }));
  }
  /** The history as a CSV file's text, oldest first */
  function historyCsv(caseData) {
    const q = v => `"${str(v).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    return [["When", "What", "Item", "Detail", "How"].join(","), ...history(caseData).reverse().map(e => [e.at, e.label, e.item, e.detail, e.byLabel].map(q).join(","))].join("\r\n");
  }

  function addPost(caseData, fields) {
    const b = state(caseData);
    if (b.posts.length >= MAX_POSTS) return { error: `The board holds ${MAX_POSTS} posts. Remove an old one first.` };
    const c = cleanPost(fields);
    if (c.error) return c;
    const post = { id: nextId(b.posts, "BP"), ...c.post };
    b.posts.push(post);
    as(post.by === "ai" ? "ai" : actor, () => note(b, "post", post.title || post.text || "Background photo", [(KINDS.find(k => k.id === post.kind) || {}).label, post.from && `from ${post.from}`, post.until && `until ${post.until}`].filter(Boolean).join(", ")));
    return { post };
  }
  function editPost(caseData, id, fields) {
    const b = state(caseData);
    const p = b.posts.find(x => x && x.id === id);
    if (!p) return { error: `No post ${id}.` };
    const c = cleanPost({ ...p, ...fields });
    if (c.error) return c;
    Object.assign(p, c.post);
    return { post: p };
  }
  function removePost(caseData, id) {
    const b = state(caseData);
    const gone = b.posts.find(x => x && x.id === id);
    if (!gone) return { error: `No post ${id}.` };
    b.posts = b.posts.filter(x => x !== gone);
    note(b, "post-removed", gone.title || gone.text || "Background photo", "");
    // an AI pick the person removed isn't picked again
    if (gone.by === "ai" && gone.src && !b.dismissed.includes(gone.src)) b.dismissed = [...b.dismissed, gone.src].slice(-500);
    return { ok: true };
  }

  /**
   * Suggestions (#1309): what the AI picked or drafted from the person's pictures and farm log. With `auto` on (the
   * default) a suggestion goes straight on the board as a post marked by: "ai"; with it off it waits for Use or Dismiss.
   * `src` says what it was made from ("photo:<exhibit>:<page>", "farm:<id>"), so the same thing isn't suggested twice.
   */
  const srcTaken = (b, src) => !!src && (b.posts.some(p => p && p.src === src) || b.suggestions.some(x => x && x.src === src) || b.dismissed.includes(src));
  function suggest(caseData, fields) {
    const b = state(caseData);
    const src = clip(fields && fields.src, 120);
    if (srcTaken(b, src)) return { skipped: true };
    if (b.auto) { const r = addPost(caseData, { ...fields, by: "ai", src }); return r.error ? r : { post: r.post, played: true }; }
    if (b.suggestions.length >= 100) return { error: "100 suggestions are waiting. Use or dismiss some first." };
    const c = cleanPost({ ...fields, by: "ai", src });
    if (c.error) return c;
    const row = { id: nextId(b.suggestions, "BS"), ...c.post };
    b.suggestions.push(row);
    return { suggestion: row };
  }
  function useSuggestion(caseData, id) {
    const b = state(caseData);
    const sgn = b.suggestions.find(x => x && x.id === id);
    if (!sgn) return { error: `No suggestion ${id}.` };
    b.suggestions = b.suggestions.filter(x => x !== sgn);
    const { id: _drop, ...fields } = sgn;
    return addPost(caseData, fields);
  }
  function dismissSuggestion(caseData, id) {
    const b = state(caseData);
    const sgn = b.suggestions.find(x => x && x.id === id);
    if (!sgn) return { error: `No suggestion ${id}.` };
    b.suggestions = b.suggestions.filter(x => x !== sgn);
    if (sgn.src && !b.dismissed.includes(sgn.src)) b.dismissed = [...b.dismissed, sgn.src].slice(-500);
    return { ok: true };
  }

  /**
   * Puts one thing the Stand board phone app sent on the board (#1314): a post (image: a small data: picture or ""),
   * a price, or sold out / back in. { done: "what changed" } or { error }. Shared, so the server can show it on the
   * counter screen before the computer has taken it.
   */
  function applyPhone(caseData, item, image = "") {
    const it = item && typeof item === "object" ? item : {};
    const m = it.meta && typeof it.meta === "object" ? it.meta : {};
    return as("phone", () => {
      if (it.kind === "boardprice") {
        if (m.price != null && m.price !== "") {
          const r = addPrice(caseData, { item: m.item, price: m.price, unit: m.unit });
          return r.error ? { error: r.error } : { done: `${r.price.item}: ${priceText(r.price)}` };
        }
        const r = editPrice(caseData, str(m.item), { soldOut: m.soldOut === "1" || m.soldOut === 1 });
        return r.error ? { error: r.error } : { done: `${r.price.item}: ${r.price.soldOut ? "sold out" : "back in"}` };
      }
      if (it.kind === "boardpost") {
        const kind = ["fresh", "special", "announcement"].includes(m.postKind) ? m.postKind : "announcement";
        const r = addPost(caseData, { kind, title: it.title, text: it.text, until: m.until, ...(cleanImage(image) ? { image } : {}) });
        return r.error ? { error: r.error } : { done: `Posted "${r.post.title || r.post.text}"` };
      }
      return { error: "Stand board can't send that." };
    });
  }

  /** "$4.50", "4.5", "4", "1,200" -> cents; null for anything that isn't a price */
  function parsePrice(v) {
    if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 1e8 ? Math.round(v) : null;
    const t = str(v).replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    const cents = Math.round(Number(t) * 100);
    return cents <= 1e8 ? cents : null;
  }
  const money = cents => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  /** "$4.50 / lb", "$3.00 each", "Sold out" */
  function priceText(p) {
    if (!p) return "";
    if (p.soldOut) return "Sold out";
    const unit = str(p.unit).trim();
    return `${money(p.price)}${unit ? (/^each$/i.test(unit) ? " each" : ` / ${unit}`) : ""}`;
  }
  function cleanPrice(fields) {
    const f = fields && typeof fields === "object" ? fields : {};
    const item = clip(f.item, 60);
    if (!item) return { error: "Name the item." };
    const price = parsePrice(f.price);
    if (price == null) return { error: "Write the price as a number, like 4.50." };
    return { price: { item, price, unit: clip(f.unit, 20), soldOut: !!f.soldOut, note: clip(f.note, 80) } };
  }
  /** History lines for what changed between an item as it was and as it is */
  function notePrice(b, was, now) {
    const t = p => priceText({ ...p, soldOut: false });
    if (t(was) !== t(now)) note(b, "price", now.item, `${t(now)} (was ${t(was)})`);
    if (!!was.soldOut !== !!now.soldOut) note(b, now.soldOut ? "sold-out" : "back-in", now.item, "");
  }
  function addPrice(caseData, fields) {
    const b = state(caseData);
    if (b.prices.length >= MAX_PRICES) return { error: `The price list holds ${MAX_PRICES} items.` };
    const c = cleanPrice(fields);
    if (c.error) return c;
    const same = b.prices.find(x => x && x.item.toLowerCase() === c.price.item.toLowerCase());
    if (same) { const was = { ...same }; Object.assign(same, c.price, { item: same.item }); notePrice(b, was, same); return { price: same, changed: true }; }
    const row = { id: nextId(b.prices, "BR"), ...c.price };
    b.prices.push(row);
    note(b, "price", row.item, priceText({ ...row, soldOut: false }));
    if (row.soldOut) note(b, "sold-out", row.item, "");
    return { price: row };
  }
  function editPrice(caseData, id, fields) {
    const b = state(caseData);
    const p = b.prices.find(x => x && (x.id === id || x.item.toLowerCase() === str(id).toLowerCase()));
    if (!p) return { error: `No item ${id} on the price list.` };
    const c = cleanPrice({ ...p, ...fields });
    if (c.error) return c;
    const was = { ...p };
    Object.assign(p, c.price);
    notePrice(b, was, p);
    return { price: p };
  }
  function removePrice(caseData, id) {
    const b = state(caseData);
    const gone = b.prices.find(x => x && x.id === id);
    if (!gone) return { error: `No item ${id}.` };
    b.prices = b.prices.filter(x => x !== gone);
    note(b, "price-removed", gone.item, priceText({ ...gone, soldOut: false }));
    return { ok: true };
  }

  /** Sets a weekday's hours ("" and "" closes it). day: 0-6 */
  function setHours(caseData, day, open, close) {
    const b = state(caseData);
    const d = Number(day);
    if (!Number.isInteger(d) || d < 0 || d > 6) return { error: "Pick a day of the week." };
    b.hours = b.hours.filter(h => h && h.day !== d);
    if (!open && !close) { note(b, "hours", DAYS[d], "Closed"); return { ok: true, closed: true }; }
    if (!HM.test(str(open)) || !HM.test(str(close))) return { error: "Write the times like 08:00 and 17:00." };
    if (close <= open) return { error: "Closing time is before opening time." };
    b.hours.push({ day: d, open, close });
    b.hours.sort((x, y) => x.day - y.day);
    note(b, "hours", DAYS[d], `${clock(open)} to ${clock(close)}`);
    return { ok: true };
  }
  function setClosure(caseData, date, note_) {
    const b = state(caseData);
    if (!ISO.test(str(date))) return { error: "Pick the day." };
    b.closures = b.closures.filter(c => c && c.date !== date);
    b.closures.push({ date, note: clip(note_, 80) });
    b.closures.sort((x, y) => x.date.localeCompare(y.date));
    note(b, "closed-day", date, clip(note_, 80));
    return { ok: true };
  }
  function removeClosure(caseData, date) { const b = state(caseData); b.closures = b.closures.filter(c => c && c.date !== date); return { ok: true }; }

  /** "8:00 am" from "08:00" */
  const clock = hm => { const [h, m] = str(hm).split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
  /** { set, open, text }: open now or not, and until when or when next. set is false with no hours kept. */
  function openNow(caseData, now = new Date()) {
    const b = read(caseData);
    if (!b.hours.length) return { set: false, open: false, text: "" };
    const today = isoDay(now), hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const closedOn = day => b.closures.find(c => c.date === day);
    const hoursOn = d => b.hours.find(h => h.day === d);
    const h = !closedOn(today) && hoursOn(now.getDay());
    if (h && hm >= h.open && hm < h.close) return { set: true, open: true, text: `Open until ${clock(h.close)}` };
    if (h && hm < h.open) return { set: true, open: false, text: `Closed. Opens today at ${clock(h.open)}` };
    for (let i = 1; i <= 14; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
      const next = !closedOn(isoDay(d)) && hoursOn(d.getDay());
      if (next) return { set: true, open: false, text: `Closed. Opens ${i === 1 ? "tomorrow" : DAYS[d.getDay()]} at ${clock(next.open)}` };
    }
    return { set: true, open: false, text: "Closed" };
  }
  /** The week's hours as lines: ["Monday  8 am to 5 pm", "Sunday  Closed", ...], Monday first */
  function hoursLines(caseData) {
    const b = read(caseData);
    if (!b.hours.length) return [];
    return [1, 2, 3, 4, 5, 6, 0].map(d => { const h = b.hours.find(x => x.day === d); return `${DAYS[d]}  ${h ? `${clock(h.open)} to ${clock(h.close)}` : "Closed"}`; });
  }

  /** Posts playing today on a channel (in their dates), newest first; kind narrows it */
  function livePosts(caseData, { now = new Date(), channel = "", kind = "" } = {}) {
    const today = isoDay(now);
    return read(caseData).posts.filter(p => p && (!p.from || p.from <= today) && (!p.until || p.until >= today) && (!channel || (p.channels || []).includes(channel)) && (!kind || p.kind === kind)).reverse();
  }
  /** Posts whose first day is still ahead (within `days`), soonest first */
  function comingPosts(caseData, { now = new Date(), channel = "", days = 60 } = {}) {
    const today = isoDay(now), limit = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12));
    return read(caseData).posts.filter(p => p && p.from && p.from > today && p.from <= limit && (!channel || (p.channels || []).includes(channel))).sort((a, b) => a.from.localeCompare(b.from));
  }
  /** Posts whose last day has passed (to tidy up) */
  const expiredPosts = (caseData, now = new Date()) => read(caseData).posts.filter(p => p && p.until && p.until < isoDay(now));

  /** A short text of the board for the agent */
  function forAgent(caseData, now = new Date()) {
    const b = read(caseData);
    return { name: b.name, tagline: b.tagline, open: openNow(caseData, now).text, hours: hoursLines(caseData),
      posts: b.posts.map(p => ({ id: p.id, kind: p.kind, title: p.title, text: p.text, from: p.from, until: p.until, channels: p.channels, picture: !!p.image })),
      prices: b.prices.map(p => ({ id: p.id, item: p.item, price: priceText(p), note: p.note })), closures: b.closures,
      ...(b.link ? { scan_card: { url: b.link.url, label: b.link.label } } : {}) };
  }

  return { cleanLink, setLink, linkUrl, applyPhone, MAX_LOG, as, setClock, history, historyCsv, KINDS, CHANNELS, LOOKS, contrast, lookOf, DAYS, MAX_POSTS, MAX_PRICES, MAX_IMAGE, state, read, cleanImage, addPost, editPost, removePost, parsePrice, money, priceText, addPrice, editPrice, removePrice,
    srcTaken, suggest, useSuggestion, dismissSuggestion, setHours, setClosure, removeClosure, clock, openNow, hoursLines, livePosts, comingPosts, expiredPosts, forAgent };
});
