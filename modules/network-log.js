// Privacy mode (issue #316): which outside hosts SuperSuit talks to and why, and whether a host stays reachable when the
// offline switch is on (only this computer and the local network: a local AI model, LM Studio on another PC, Docker
// helpers). Used by server.js, which wraps fetch with it, and by the browser's Network panel. No DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NetworkLog = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const hostOf = url => { try { return new URL(String(url)).hostname.toLowerCase().replace(/^\[|\]$/g, ""); } catch { return ""; } };

  /** This computer or a private network: still reachable while offline */
  function isLocalHost(host) {
    const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
    if (!h) return false;
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".lan") || h.endsWith(".internal") || h.endsWith(".home.arpa")) return true;
    if (!h.includes(".") && !h.includes(":")) return true; // a bare name: a Docker service or a PC on the network
    const v4 = h.replace(/^::ffff:/, "").match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (v4) {
      const [a, b] = [Number(v4[1]), Number(v4[2])];
      return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a === 0;
    }
    return h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h);
  }

  const PURPOSES = [
    [/courtlistener\.com$/, "Case law and court records (CourtListener)"],
    [/opencorporates\.com$/, "Company records (OpenCorporates)"],
    [/archive\.org$/, "Web capture (Internet Archive)"],
    [/(^|\.)openai\.com$/, "AI (OpenAI)"],
    [/(^|\.)anthropic\.com$/, "AI (Anthropic)"],
    [/generativelanguage\.googleapis\.com$|aiplatform\.googleapis\.com$/, "AI (Google)"],
    [/openrouter\.ai$/, "AI (OpenRouter)"],
    [/groq\.com$/, "AI (Groq)"],
    [/mistral\.ai$/, "AI (Mistral)"],
    [/together\.(ai|xyz)$/, "AI (Together)"],
    [/deepseek\.com$/, "AI (DeepSeek)"],
    [/x\.ai$/, "AI (xAI)"],
    [/cdnjs\.cloudflare\.com$|cdn\.jsdelivr\.net$|unpkg\.com$/, "Page libraries (PDF, Word and zip readers)"],
    [/github\.com$|githubusercontent\.com$/, "App updates (GitHub)"],
    [/fcm\.googleapis\.com$|push\.apple\.com$|push\.services\.mozilla\.com$|notify\.windows\.com$/, "Phone reminders (your phone's push service)"]
  ];
  /** A plain-words reason for a request, from its host or the caller's own label */
  function purposeOf(url, label) {
    if (label) return label;
    const h = hostOf(url) || String(url || "");
    if (isLocalHost(h)) return "This computer or your network";
    const hit = PURPOSES.find(([re]) => re.test(h));
    return hit ? hit[1] : "Other";
  }

  /** Features that need the internet, shown in the Network panel and switched off while offline */
  const ONLINE_FEATURES = [
    "Cloud AI models (OpenAI, Anthropic, Google and others); a local model keeps working",
    "Case law and precedent search, citation checks against CourtListener, judge research",
    "Public records: court dockets, company records, docket watch",
    "Web capture of a page as evidence",
    "Reminders sent to your phone (through its push service; only the kind and date unless you turn on titles)",
    "Page libraries load from the internet when the page opens (PDF, Word and zip readers)"
  ];

  function blockedMessage(host) {
    return `Offline mode is on, so SuperSuit didn't connect to ${host}. Turn it off in Privacy & network to use this.`;
  }

  /** A bounded in-memory list of requests */
  function createLog({ max = 500 } = {}) {
    const entries = [];
    return {
      record(e) {
        const url = String(e.url || "");
        const host = e.host || hostOf(url);
        const entry = { at: e.at || new Date().toISOString(), host, method: String(e.method || "GET").toUpperCase(), purpose: purposeOf(url || host, e.purpose),
          sent: Number(e.sent) || 0, received: Number(e.received) || 0, status: e.status || 0, blocked: !!e.blocked, failed: !!e.failed, local: isLocalHost(host), source: e.source || "server" };
        entries.push(entry);
        if (entries.length > max) entries.splice(0, entries.length - max);
        return entry;
      },
      list: () => entries.slice(),
      clear() { entries.length = 0; }
    };
  }

  /** Requests grouped by host, outside hosts first */
  function summary(entries) {
    const by = new Map();
    for (const e of entries || []) {
      const s = by.get(e.host) || { host: e.host, purpose: e.purpose, local: e.local, count: 0, blocked: 0, sent: 0, received: 0, last: "" };
      s.count++; if (e.blocked) s.blocked++; if (e.failed) s.failed = (s.failed || 0) + 1;
      s.sent += e.sent || 0; s.received += e.received || 0;
      if (String(e.at) > s.last) s.last = e.at;
      by.set(e.host, s);
    }
    return [...by.values()].sort((a, b) => (a.local - b.local) || b.count - a.count);
  }

  const bytes = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n || 0} B`);

  return { hostOf, isLocalHost, purposeOf, ONLINE_FEATURES, blockedMessage, createLog, summary, bytes };
});
