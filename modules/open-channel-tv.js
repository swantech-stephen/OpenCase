// Function Module: the case channel on a TV (issue #1253). A secret link any browser on this network opens (a smart
// TV, an old tablet on the wall, another computer) and plays the channel from the case as it is saved, with no
// sign-in there. The server side is channel-feed.js (/api/channel/tv, /tv/:token). Shown inside the Case channel
// window (open-case-channel.js).

const ctvEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** What the TV link keeps: the channel's segments and seconds per card, and the TV's own private room (on unless
 *  turned off for the TV: a TV is usually in a room others walk through) */
window.channelTvOptions = function channelTvOptions(privacy = true) {
  const p = window.caseChannelPrefs ? caseChannelPrefs() : {};
  return { privacy: privacy !== false, include: Array.isArray(p.include) ? p.include : null, cardSeconds: Number(p.cardSeconds) || 9, schedule: !!p.schedule, corner: p.corner !== false, reviewDay: Number.isInteger(p.reviewDay) ? p.reviewDay : 0,
    lang: window.currentLanguage ? currentLanguage() : "en" };
};

/** The link's state from the server: { on, url, options, lastUsed, reachable, ... } or { error }.
 *  method: GET, POST (a new link), PUT (new choices, same address) or DELETE (off) */
window.channelTv = async function channelTv(method = "GET", options = null) {
  if (window.IS_DEMO) return { error: "A TV plays the channel from SuperSuit running on your own computer. The demo runs only in this browser tab; Open the channel window still works here." };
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
  if (window.IS_DEMO) draw({ error: "A TV plays the channel from SuperSuit running on your own computer. The demo runs only in this browser tab; Open the channel window still works here." });
  else channelTv().then(draw);
  return {
    update: async () => {
      if (!link.on) return;
      const out = await channelTv("PUT", channelTvOptions(!link.options || link.options.privacy !== false));
      if (!out.error) draw(out);
    }
  };
};

/** All my matters (#1273): the link that rotates every case you own. method as channelTv; options { privacy, skip } */
window.channelMatters = async function channelMatters(method = "GET", options = null) {
  if (window.IS_DEMO) return { error: "Sign in to play your matters on a TV." };
  try {
    const init = { method };
    if (method === "POST" || method === "PUT") { init.headers = { "Content-Type": "application/json" }; init.body = JSON.stringify({ options: { ...channelTvOptions(options ? options.privacy : true), skip: (options && options.skip) || [] } }); }
    const res = await fetch("/api/channel/matters", init);
    const body = await res.json().catch(() => ({}));
    return res.ok ? body : { error: body.error || "Couldn't reach the TV link." };
  } catch { return { error: "Couldn't reach SuperSuit." }; }
};

/** The inside of the All my matters section */
window.channelMattersHtml = function channelMattersHtml(link, svg = "") {
  if (link.error) return `<p class="field-hint">${ctvEsc(link.error)}</p>`;
  const cases = (link.cases || []).filter(c => !c.archived);
  if (!link.on) {
    return `<p>One link that rotates every case you have (${cases.length}), each opening with its own title card and next date. For a wall screen that keeps all of it in view.</p>
      <button type="button" class="btn" data-ctm="make"${cases.length ? "" : " disabled"}>Play all my matters on a TV</button>`;
  }
  const o = link.options || {};
  const skip = new Set((o.skip || []).map(Number));
  return `${svg ? `<div class="phone-qr-code ctv-qr" aria-label="QR code for the all matters link">${svg}</div>` : ""}
    <div class="phone-qr-url ctm-url">${ctvEsc(link.url)}</div>
    <fieldset class="ctm-cases"><legend>Matters on this link</legend>
      ${cases.map(c => `<label><input type="checkbox" data-ctm-case="${Number(c.id)}"${skip.has(Number(c.id)) ? "" : " checked"}> ${ctvEsc(c.name)}</label>`).join("")}
    </fieldset>
    <label class="cc-opt"><input type="checkbox" data-ctm-opt="privacy"${o.privacy ? " checked" : ""}> Private room on the TV</label>
    <p class="field-hint">${o.privacy ? 'Private room is on: matters show as "Matter 1", "Matter 2", with no names, pictures or private exhibits.' : "Private room is off: each matter's name and its pictures show."} Archived cases are left out. Anyone with this link can watch, so keep it to the screens you mean.</p>
    <div class="ctv-actions"><button type="button" class="btn" data-ctm="copy">Copy the link</button><button type="button" class="btn" data-ctm="make">Make a new link</button><button type="button" class="btn btn-danger" data-ctm="off">Turn the link off</button></div>`;
};

window.mountChannelMatters = function mountChannelMatters(box) {
  let link = { on: false };
  const choices = () => ({ privacy: !!(box.querySelector("[data-ctm-opt=privacy]") || {}).checked,
    skip: [...box.querySelectorAll("[data-ctm-case]")].filter(x => !x.checked).map(x => Number(x.dataset.ctmCase)) });
  const draw = async next => {
    link = next;
    let svg = "";
    if (link.on && window.loadQrLibrary) { try { await loadQrLibrary(); const qr = qrcode(0, "M"); qr.addData(link.url); qr.make(); svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* the address still shows */ } }
    box.innerHTML = channelMattersHtml(link, svg);
    box.querySelectorAll("[data-ctm]").forEach(b => b.onclick = async () => {
      const act = b.dataset.ctm;
      if (act === "copy") { try { await navigator.clipboard.writeText(link.url); notify("TV link copied.", "success"); } catch { notify("Select the link and copy it.", "info"); } return; }
      if (act === "off" && !(await confirmDialog({ title: "Turn the TV link off", message: "Turn the all matters link off? Screens playing it stop.", confirmLabel: "Turn off", danger: true }))) return;
      b.disabled = true;
      const out = await channelMatters(act === "off" ? "DELETE" : "POST", link.on ? choices() : { privacy: true, skip: [] });
      if (out.error) { notify(out.error, "error"); b.disabled = false; return; }
      draw(out);
    });
    box.querySelectorAll("[data-ctm-case], [data-ctm-opt]").forEach(x => x.onchange = async () => {
      const out = await channelMatters("PUT", choices());
      if (out.error) { notify(out.error, "error"); x.checked = !x.checked; return; }
      draw(out);
    });
  };
  if (window.IS_DEMO) draw({ error: "Sign in to play your matters on a TV." });
  else channelMatters().then(draw);
};
