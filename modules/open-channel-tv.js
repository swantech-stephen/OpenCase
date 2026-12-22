// Function Module: the case channel on a TV (issue #1253). A secret link any browser on this network opens (a smart
// TV, an old tablet on the wall, another computer) and plays the channel from the case as it is saved, with no
// sign-in there. The server side is channel-feed.js (/api/channel/tv, /tv/:token). Shown inside the Case channel
// window (open-case-channel.js).

const ctvEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** What the TV link keeps: the channel's segments and seconds per card, and the TV's own private room (on unless
 *  turned off for the TV: a TV is usually in a room others walk through) */
window.channelTvOptions = function channelTvOptions(privacy = true) {
  const p = window.caseChannelPrefs ? caseChannelPrefs() : {};
  return { privacy: privacy !== false, include: Array.isArray(p.include) ? p.include : null, cardSeconds: Number(p.cardSeconds) || 9,
    lang: window.currentLanguage ? currentLanguage() : "en" };
};

/** The link's state from the server: { on, url, options, lastUsed, reachable, ... } or { error }.
 *  method: GET, POST (a new link), PUT (new choices, same address) or DELETE (off) */
window.channelTv = async function channelTv(method = "GET", options = null) {
  if (window.IS_DEMO) return { error: "Sign in to play the channel on a TV." };
  try {
    const init = { method };
    if (method === "POST" || method === "PUT") { init.headers = { "Content-Type": "application/json" }; init.body = JSON.stringify({ options: options || channelTvOptions() }); }
    const res = await fetch("/api/channel/tv", init);
    const body = await res.json().catch(() => ({}));
    return res.ok ? body : { error: body.error || "Couldn't reach the TV link." };
  } catch { return { error: "Couldn't reach SuperSuit." }; }
};

/** The inside of the TV section for a link's state */
window.channelTvHtml = function channelTvHtml(link, svg = "", remoteSvg = "") {
  if (link.error) return `<p class="field-hint">${ctvEsc(link.error)}</p>`;
  if (!link.on) {
    return `<p>Leave the channel rolling on a TV or an old tablet: open a link in its browser, no sign-in there. It plays the case as it is saved, and picks up new records by itself.</p>
      <button type="button" class="btn" data-ctv="make">Play on a TV</button>`;
  }
  const seen = link.lastUsed ? new Date(link.lastUsed).toLocaleString() : "";
  const o = link.options || {};
  return `<p>Open this link in the TV's or tablet's web browser, or scan the code. Press F there for full screen.</p>
    ${svg ? `<div class="phone-qr-code ctv-qr" aria-label="QR code for the TV link">${svg}</div>` : ""}
    <div class="phone-qr-url ctv-url">${ctvEsc(link.url)}</div>
    ${link.remoteUrl ? `<details class="ctv-remote"><summary>Use your phone as the remote</summary>
      <p>Scan this on your phone for Pause, Previous and Next on the TV, and to see what's on screen there. The remote can't change the case.</p>
      ${remoteSvg ? `<div class="phone-qr-code ctv-qr" aria-label="QR code for the phone remote">${remoteSvg}</div>` : ""}
      <div class="phone-qr-url ctv-remote-url">${ctvEsc(link.remoteUrl)}</div></details>` : ""}
    <label class="cc-opt"><input type="checkbox" data-ctv-opt="privacy"${o.privacy ? " checked" : ""}> Private room on the TV</label>
    <p class="field-hint ctv-private">${o.privacy ? "Private room is on for the TV: no names, pictures or private exhibits." : "Private room is off for the TV: names, pictures and exhibit pages show."} What it plays and how long each card stays follow the choices above.</p>
    ${link.reachable ? "" : `<p class="field-hint">Right now other devices can't reach this address: open Phone upload on the toolbar and press Let my phone connect.</p>`}
    <p class="field-hint">${seen ? `Last played: ${ctvEsc(seen)}.` : "Nothing has played it yet."} Anyone with this link can watch the channel, so keep it to the screens you mean. A new link ends the old one. Cards can't be added to the case from the TV.</p>
    <div class="ctv-actions"><button type="button" class="btn" data-ctv="copy">Copy the link</button><button type="button" class="btn" data-ctv="make">Make a new link</button><button type="button" class="btn btn-danger" data-ctv="off">Turn the link off</button></div>`;
};

/** Fills a box with the TV section, and returns update() to send the channel's new choices to a link that's on */
window.mountChannelTv = function mountChannelTv(box) {
  let link = { on: false };
  const draw = async next => {
    link = next;
    let svg = "", remoteSvg = "";
    const qrOf = url => { const qr = qrcode(0, "M"); qr.addData(url); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); };
    if (link.on && window.loadQrLibrary) { try { await loadQrLibrary(); svg = qrOf(link.url); if (link.remoteUrl) remoteSvg = qrOf(link.remoteUrl); } catch { /* the address still shows */ } }
    box.innerHTML = channelTvHtml(link, svg, remoteSvg);
    box.querySelectorAll("[data-ctv]").forEach(b => b.onclick = async () => {
      const act = b.dataset.ctv;
      if (act === "copy") { try { await navigator.clipboard.writeText(link.url); notify("TV link copied.", "success"); } catch { notify("Select the link and copy it.", "info"); } return; }
      if (act === "off" && !(await confirmDialog({ title: "Turn the TV link off", message: "Turn the TV link off? Screens playing it stop.", confirmLabel: "Turn off", danger: true }))) return;
      b.disabled = true;
      const out = await channelTv(act === "off" ? "DELETE" : "POST");
      if (out.error) { notify(out.error, "error"); b.disabled = false; return; }
      draw(out);
    });
    const priv = box.querySelector("[data-ctv-opt=privacy]");
    if (priv) priv.onchange = async () => {
      const out = await channelTv("PUT", channelTvOptions(priv.checked));
      if (out.error) { notify(out.error, "error"); priv.checked = !priv.checked; return; }
      draw(out);
    };
  };
  if (window.IS_DEMO) draw({ error: "Sign in to play the channel on a TV." });
  else channelTv().then(draw);
  return {
    update: async () => {
      if (!link.on) return;
      const out = await channelTv("PUT", channelTvOptions(!link.options || link.options.privacy !== false));
      if (!out.error) draw(out);
    }
  };
};
