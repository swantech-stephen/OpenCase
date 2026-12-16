// Online accounts (#460): which public sites have an account under a username or email from People. The server
// checks only the sites listed here that the person has turned on, one at a time, with no logins, when the person
// presses Search. Each site says how a missing account looks (a 404, or a phrase on the page), so a hit is
// explainable later; sites that hide profiles behind a login are links to check by hand, never "found".
// Hits are saved on the person with the date checked and how each was found, and as findings in Research.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OnlineAccounts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();

  // check: "status" = the profile URL answers 404 (or 410) when there is no such account;
  //        "absent" = the page answers 200 either way, and `absent` is a phrase only the missing-account page has;
  //        "present" = a phrase only a real profile has; "link" = needs a login or scripts, so only a link is given.
  const SITES = [
    { id: "github", name: "GitHub", url: "https://github.com/{u}", check: "status", on: true },
    { id: "gitlab", name: "GitLab", url: "https://gitlab.com/api/v4/users?username={u}", profile: "https://gitlab.com/{u}", check: "present", present: "\"username\"", on: true },
    { id: "reddit", name: "Reddit", url: "https://www.reddit.com/user/{u}/about.json", profile: "https://www.reddit.com/user/{u}", check: "status", on: true },
    { id: "youtube", name: "YouTube", url: "https://www.youtube.com/@{u}", check: "status", on: true },
    { id: "medium", name: "Medium", url: "https://medium.com/@{u}", check: "status", on: true },
    { id: "soundcloud", name: "SoundCloud", url: "https://soundcloud.com/{u}", check: "status", on: true },
    { id: "vimeo", name: "Vimeo", url: "https://vimeo.com/{u}", check: "status", on: true },
    { id: "linktree", name: "Linktree", url: "https://linktr.ee/{u}", check: "status", on: true },
    { id: "patreon", name: "Patreon", url: "https://www.patreon.com/{u}", check: "status", on: true },
    { id: "cashapp", name: "Cash App", url: "https://cash.app/${u}", check: "status", on: true },
    { id: "telegram", name: "Telegram", url: "https://t.me/{u}", check: "present", present: "tgme_page_title", on: true },
    { id: "mastodon", name: "Mastodon (mastodon.social)", url: "https://mastodon.social/api/v1/accounts/lookup?acct={u}", profile: "https://mastodon.social/@{u}", check: "status", on: true },
    { id: "bluesky", name: "Bluesky", url: "https://bsky.social/xrpc/com.atproto.identity.resolveHandle?handle={u}.bsky.social", profile: "https://bsky.app/profile/{u}.bsky.social", check: "present", present: "\"did\"", on: true },
    { id: "keybase", name: "Keybase", url: "https://keybase.io/_/api/1.0/user/lookup.json?usernames={u}", profile: "https://keybase.io/{u}", check: "present", present: "\"basics\"", on: true },
    { id: "devto", name: "DEV", url: "https://dev.to/{u}", check: "status", on: false },
    { id: "etsy", name: "Etsy shop", url: "https://www.etsy.com/shop/{u}", check: "status", on: false },
    { id: "gravatar", name: "Gravatar (by email)", url: "https://en.gravatar.com/{hash}.json", profile: "https://gravatar.com/{hash}", check: "status", email: true, on: true },
    { id: "facebook", name: "Facebook", url: "https://www.facebook.com/{u}", check: "link", on: true },
    { id: "instagram", name: "Instagram", url: "https://www.instagram.com/{u}/", check: "link", on: true },
    { id: "tiktok", name: "TikTok", url: "https://www.tiktok.com/@{u}", check: "link", on: true },
    { id: "x", name: "X (Twitter)", url: "https://x.com/{u}", check: "link", on: true },
    { id: "threads", name: "Threads", url: "https://www.threads.net/@{u}", check: "link", on: false },
    { id: "snapchat", name: "Snapchat", url: "https://www.snapchat.com/add/{u}", check: "link", on: false },
    { id: "venmo", name: "Venmo", url: "https://account.venmo.com/u/{u}", check: "link", on: false },
    { id: "linkedin", name: "LinkedIn", url: "https://www.linkedin.com/in/{u}", check: "link", on: false }
  ];
  const site = id => SITES.find(s => s.id === id) || null;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

  /** A username the sites accept: letters, digits, dot, dash and underscore; an email is kept whole */
  function cleanUsername(raw) {
    const v = str(raw).replace(/^@/, "").replace(/^\$/, "");
    if (EMAIL.test(v)) return v.toLowerCase();
    return /^[A-Za-z0-9._-]{2,40}$/.test(v) ? v : "";
  }

  /** Usernames and emails to try for a person: handles and emails in contact and aliases, and the name run together */
  function candidates(person) {
    if (!person) return [];
    const out = [];
    const add = v => { const c = cleanUsername(v); if (c && !out.some(o => o.toLowerCase() === c.toLowerCase())) out.push(c); };
    const text = [person.contact, ...(person.aliases || []), person.notes].map(str).join(" ");
    (text.match(/[^\s@,;()<>]+@[^\s@,;()<>]+\.[a-z]{2,}/gi) || []).forEach(e => { add(e); add(e.split("@")[0]); });
    (text.match(/(?:^|[\s(,;])[@$]([A-Za-z0-9._-]{2,40})/g) || []).forEach(h => add(h.replace(/^[\s(,;]*[@$]/, "")));
    (person.aliases || []).forEach(a => { if (/^[A-Za-z0-9._-]{3,40}$/.test(str(a))) add(a); });
    const parts = str(person.name).toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
    if (parts.length >= 2 && !/\b(llc|inc|corp|co|company|ltd)\b/.test(str(person.name).toLowerCase())) { add(parts.join("")); add(parts.join(".")); add(parts.join("_")); }
    return out.slice(0, 12);
  }

  /** The sites a search covers: the ones turned on that fit the kind of name (email vs username) */
  function sitesFor(username, enabled) {
    const isEmail = EMAIL.test(username);
    const on = Array.isArray(enabled) ? new Set(enabled) : new Set(SITES.filter(s => s.on).map(s => s.id));
    return SITES.filter(s => on.has(s.id) && (isEmail ? s.email : !s.email));
  }

  const fill = (tpl, u, hash) => tpl.replace("{u}", encodeURIComponent(u)).replace("{hash}", hash || "");
  /** The address the server requests, and the profile link a person opens */
  function urls(s, username, hash = "") {
    return { check: fill(s.url, username, hash), profile: fill(s.profile || s.url, username, hash) };
  }

  /** found | missing | unknown, and the sentence that explains it, from the site's answer */
  function classify(s, { status = 0, body = "", error = "" } = {}) {
    if (s.check === "link") return { result: "check", how: "This site shows profiles only when signed in; open the link to check by hand." };
    if (error) return { result: "unknown", how: `The check didn't finish: ${error}` };
    if (status === 429) return { result: "unknown", how: "The site asked us to slow down (429); try again later." };
    if (s.check === "status") {
      if (status === 404 || status === 410) return { result: "missing", how: `No account: the profile address answered ${status}.` };
      if (status >= 200 && status < 300) return { result: "found", how: `The profile address answered ${status}; a missing account answers 404.` };
      return { result: "unknown", how: `The site answered ${status}, which doesn't say either way.` };
    }
    if (s.check === "present") {
      if (status >= 200 && status < 300 && String(body).includes(s.present)) return { result: "found", how: `The site's answer has the profile's marker (${s.present.replace(/"/g, "")}).` };
      if ((status >= 200 && status < 300) || status === 400 || status === 404) return { result: "missing", how: `No account: the site's answer (${status}) has no profile.` };
      return { result: "unknown", how: `The site answered ${status}, which doesn't say either way.` };
    }
    return { result: "unknown", how: "" };
  }

  const state = person => { if (!Array.isArray(person.onlineChecks)) person.onlineChecks = []; return person.onlineChecks; };
  /** Save a search on the person: when, which name, and every site's answer */
  function saveCheck(person, { username, at, results }) {
    if (!person) return { error: "Person not found." };
    const list = state(person);
    const check = { username: str(username), at: at || new Date().toISOString(),
      results: (results || []).map(r => ({ site: str(r.site), name: str(r.name), result: str(r.result), how: str(r.how).slice(0, 300), url: str(r.url), status: Number(r.status) || 0 })) };
    const i = list.findIndex(c => c.username.toLowerCase() === check.username.toLowerCase());
    if (i >= 0) list.splice(i, 1);
    list.unshift(check);
    if (list.length > 20) list.length = 20;
    return { check };
  }
  const hits = person => state(person).flatMap(c => c.results.filter(r => r.result === "found").map(r => ({ ...r, username: c.username, at: c.at })));

  return { SITES, site, cleanUsername, candidates, sitesFor, urls, classify, saveCheck, hits, EMAIL };
});
