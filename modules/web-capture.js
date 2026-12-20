// Web page capture (issue #210): the parts shared by the server and the browser. Checks a URL is safe to fetch,
// builds a WARC 1.1 file (the web-archiving standard) from the server's own request and response, and writes
// the capture's manifest. No DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WebCapture = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const enc = s => new TextEncoder().encode(s);

  function checkUrl(raw) {
    let u;
    try { u = new URL(String(raw || "").trim()); } catch { return { ok: false, error: "That isn't a web address. Paste the full address, starting with https://" }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "Only http:// and https:// pages can be captured." };
    if (u.username || u.password) return { ok: false, error: "Leave the user name and password out of the address." };
    u.hash = "";
    return { ok: true, url: u.toString(), host: u.hostname.replace(/^\[|\]$/g, "") };
  }

  // Addresses the server must not be made to fetch (its own machine and private networks)
  function isPrivateAddress(ip) {
    const a = String(ip || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
    const m = a.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (m) {
      const [x, y] = [Number(m[1]), Number(m[2])];
      return x === 10 || x === 127 || x === 0 || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 100 && y >= 64 && y <= 127) || x >= 224
        || (x === 192 && y === 0 && Number(m[3]) === 0) || (x === 198 && (y === 18 || y === 19));   // IETF and benchmarking ranges
    }
    if (!a.includes(":")) return true;          // not an address we understand: refuse
    const groups = ipv6Groups(a);
    if (!groups) return true;
    // An IPv4 address carried inside IPv6 (::ffff:1.2.3.4, ::1.2.3.4, 64:ff9b::1.2.3.4) is judged as that IPv4 address
    const zeros = n => groups.slice(0, n).every(g => g === 0);
    const v4 = () => `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
    if ((zeros(5) && (groups[5] === 0xffff || groups[5] === 0)) || (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every(g => g === 0))) {
      if (zeros(7) && groups[7] <= 1) return true; // :: and ::1
      return isPrivateAddress(v4());
    }
    // 6to4 (2002::/16) carries an IPv4 address in its second and third groups; Teredo (2001:0::/32) tunnels to
    // an address that can't be checked here, so it's refused
    if (groups[0] === 0x2002) return isPrivateAddress(`${groups[1] >> 8}.${groups[1] & 255}.${groups[2] >> 8}.${groups[2] & 255}`);
    if (groups[0] === 0x2001 && groups[1] === 0) return true;
    // Only global unicast (2000::/3) is public; everything else is local, private, multicast or reserved
    return (groups[0] & 0xe000) !== 0x2000;
  }

  // "2001:db8::1" -> 8 numbers, or null if it isn't IPv6
  function ipv6Groups(a) {
    let s = a, tail = [];
    const dotted = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
    if (dotted) {
      const p = dotted[2].split(".").map(Number);
      if (p.some(n => n > 255)) return null;
      tail = [(p[0] << 8) | p[1], (p[2] << 8) | p[3]];
      s = dotted[1].endsWith("::") ? dotted[1] : dotted[1].slice(0, -1);
    }
    const halves = s.split("::");
    if (halves.length > 2) return null;
    const part = h => (h ? h.split(":") : []).map(x => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
    const head = part(halves[0]), back = halves.length === 2 ? part(halves[1]) : [];
    const need = 8 - tail.length;
    let groups;
    if (halves.length === 2) {
      const fill = need - head.length - back.length;
      if (fill < 0) return null;
      groups = [...head, ...Array(fill).fill(0), ...back, ...tail];
    } else groups = [...head, ...tail];
    if (groups.length !== 8 || groups.some(n => Number.isNaN(n))) return null;
    return groups;
  }

  const uuid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "00000000-0000-4000-8000-000000000000".replace(/0/g, () => Math.floor(Math.random() * 16).toString(16)));

  function concat(parts) {
    const len = parts.reduce((n, p) => n + p.length, 0), out = new Uint8Array(len);
    let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  function record(type, url, date, block, extra = {}) {
    const head = [`WARC/1.1`, `WARC-Type: ${type}`, `WARC-Record-ID: <urn:uuid:${uuid()}>`, `WARC-Date: ${date}`];
    if (url) head.push(`WARC-Target-URI: ${url}`);
    for (const [k, v] of Object.entries(extra)) if (v) head.push(`${k}: ${v}`);
    head.push(`Content-Length: ${block.length}`);
    return concat([enc(head.join("\r\n") + "\r\n\r\n"), block, enc("\r\n\r\n")]);
  }
  const headerBlock = (first, headers) => enc([first, ...Object.entries(headers || {}).map(([k, v]) => `${k}: ${v}`)].join("\r\n") + "\r\n\r\n");

  /** A WARC file: warcinfo, then the request and response for each hop (redirects included). Returns bytes. */
  function buildWarc({ at, hops, software = "SuperSuit" }) {
    const date = new Date(at).toISOString().replace(/\.\d+Z$/, "Z");
    const parts = [record("warcinfo", "", date, enc(`software: ${software}\r\nformat: WARC File Format 1.1\r\n`), { "Content-Type": "application/warc-fields" })];
    for (const h of hops) {
      const u = new URL(h.url);
      parts.push(record("request", h.url, date, headerBlock(`GET ${u.pathname}${u.search} HTTP/1.1`, { Host: u.host, ...(h.requestHeaders || {}) }), { "Content-Type": "application/http; msgtype=request", "WARC-IP-Address": h.ip }));
      const body = h.body || new Uint8Array(0);
      parts.push(record("response", h.url, date, concat([headerBlock(`HTTP/1.1 ${h.status} ${h.statusText || ""}`.trim(), h.responseHeaders), body]), { "Content-Type": "application/http; msgtype=response", "WARC-IP-Address": h.ip }));
    }
    return concat(parts);
  }

  /** The capture record as readable text, saved with the capture */
  function manifest(c) {
    const lines = [
      "SuperSuit web capture",
      `Requested address: ${c.url}`,
      `Final address: ${c.finalUrl}`,
      `Captured (server time, UTC): ${c.at}`,
      `Server IP address of the page: ${c.ip || "unknown"}`,
      `HTTP status: ${c.status}`,
      c.redirects && c.redirects.length ? `Redirects: ${c.redirects.join(" -> ")}` : "",
      c.title ? `Page title: ${c.title}` : "",
      c.archiveUrl ? `Internet Archive copy: ${c.archiveUrl}` : (c.archiveError ? `Internet Archive: not saved (${c.archiveError})` : ""),
      "",
      "Response headers:",
      ...Object.entries(c.headers || {}).map(([k, v]) => `  ${k}: ${v}`),
      "",
      "Files (SHA-256):",
      ...(c.files || []).map(f => `  ${f.sha256}  ${f.name}`),
      c.browserNote ? `\n${c.browserNote}` : ""
    ];
    return lines.filter(l => l !== "").join("\n").replace(/\nResponse headers:/, "\n\nResponse headers:").replace(/\nFiles \(SHA-256\):/, "\n\nFiles (SHA-256):") + "\n";
  }

  const fileName = (c, ext) => {
    let host = "page"; try { host = new URL(c.finalUrl || c.url).hostname.replace(/^www\./, ""); } catch {}
    return `Web capture ${host} ${String(c.at).slice(0, 19).replace(/[:T]/g, "-")}.${ext}`;
  };

  /** A bookmarklet that opens the capture dialog in SuperSuit for the page you're on */
  const bookmarklet = base => `javascript:(function(){window.open(${JSON.stringify(String(base).replace(/\/+$/, "") + "/#capture=")}+encodeURIComponent(location.href),"_blank")})()`;

  return { checkUrl, isPrivateAddress, buildWarc, manifest, fileName, bookmarklet };
});
