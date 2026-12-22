// Function Module: openChannelBoard (#1305). The channel board: what's fine for anyone to see on a screen. Posts, a
// price list and opening hours, kept apart from the rest of the matter (ChannelBoard). Public channels play only this.

/** A picture file made small enough for a post: a JPEG data: URL at most 1280 px wide, or "" if it can't be read */
window.channelBoardPicture = async function channelBoardPicture(file, sizes = [[1280, 0.82], [1024, 0.72], [800, 0.6], [640, 0.5]]) {
  if (!file || !/^image\//.test(file.type || "")) return "";
  try {
    const bmp = await createImageBitmap(file);
    for (const [max, q] of sizes) {
      const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
      const g = c.getContext("2d");
      // a see-through picture (a logo) goes on white, since a JPEG has no see-through
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", q);
      if (ChannelBoard.cleanImage(url)) return url;
    }
  } catch { /* not a picture the browser can read */ }
  return "";
};

/** Sets the board's Scan card (#1323), making the code's squares with the QR library: { link } or { error } */
window.setChannelBoardLink = async function setChannelBoardLink(url, label, { by = "you" } = {}) {
  const full = ChannelBoard.linkUrl(url);
  if (!full) return ChannelBoard.as(by, () => ChannelBoard.setLink(caseData, { url: "" }));
  if (!/^https?:\/\//i.test(full)) return { error: "The link has to be a web address (https://…)." };
  let qr = "";
  try {
    await loadQrLibrary();
    const code = qrcode(0, "M"); code.addData(full); code.make();
    const n = code.getModuleCount();
    let bits = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) bits += code.isDark(r, c) ? "1" : "0";
    qr = `${n}:${bits}`;
  } catch { return { error: "The code couldn't be made (the QR library didn't load). Check your connection and try again." }; }
  return ChannelBoard.as(by, () => ChannelBoard.setLink(caseData, { url: full, label, qr }));
};

window.openChannelBoard = function openChannelBoard() {
  const content = document.createElement("div");
  content.className = "channel-board";
  const done = openDialog({ title: "Channel board", content, actions: [{ label: "Close", value: null }] });
  let error = "", picture = "", editing = "", filling = "", fillNote = "", histItem = "", linkError = "";
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const kindLabel = id => (ChannelBoard.KINDS.find(k => k.id === id) || {}).label || id;

  const render = () => {
    const b = ChannelBoard.state(caseData);
    const now = today();
    const open = ChannelBoard.openNow(caseData);
    const ed = editing ? b.posts.find(p => p.id === editing) : null;
    const when = p => (p.until && p.until < now ? "Ended" : p.from && p.from > now ? `Starts ${p.from}` : p.until ? `Until ${p.until}` : "Playing");
    content.innerHTML = `
      <p class="cb-intro">What's fine for anyone to see on a screen: a counter, a waiting room, the kitchen. Public channels play only what's on this board. Nothing else in your records can show there.</p>
      <fieldset class="cb-name"><legend>Name on the screen</legend>
        <label>Name <input type="text" data-cb-name maxlength="80" value="${esc(b.name)}" placeholder="e.g. Three Pigs Farm"></label>
        <label>A line under it <input type="text" data-cb-tagline maxlength="120" value="${esc(b.tagline)}" placeholder="e.g. Pasture-raised since 1998"></label>
        <label>Look <select data-cb-look>${ChannelBoard.LOOKS.map(l => `<option value="${l.id}"${(b.look || "newsroom") === l.id ? " selected" : ""}>${esc(l.label)}</option>`).join("")}</select></label>
        <label>Your colour <input type="color" data-cb-accent value="${esc(ChannelBoard.lookOf(caseData).accent)}"></label>
        <label>Logo <input type="file" accept="image/*" data-cb-logo></label>
        ${b.logo ? `<p class="cb-pic"><img alt="Your logo" src="${esc(b.logo)}"> <button type="button" class="btn btn-small btn-ghost" data-cb-nologo>No logo</button></p>` : ""}
        ${b.accent && ChannelBoard.lookOf(caseData).accent !== b.accent.toLowerCase() ? `<p class="field-hint">That colour is hard to read on this look, so the look's own colour is used.</p>` : ""}
      </fieldset>

      <h3>Play it</h3>
      <div class="cb-play" data-cb-play>${playHtml()}</div>

      <h3>Let the AI fill it</h3>
      <div class="cb-ai">
        <p class="cb-intro">It looks through your pictures for ones that suit a public screen (fields, animals, produce, the stand) and uses them as backgrounds, and it posts today's harvest from the farm log as Fresh today. It skips papers, screens, close-up faces and anything marked private, and it never reads the rest of your records for this.</p>
        <div class="cb-play-row"><button type="button" class="btn btn-primary" data-cb-fill${filling ? " disabled" : ""}>${filling ? esc(filling) : "Look through my pictures and farm log"}</button>
          <label class="cb-auto"><input type="checkbox" data-cb-auto${b.auto ? " checked" : ""}> Put the AI's picks straight on the screen</label></div>
        ${fillNote ? `<p class="cb-fillnote" role="status">${esc(fillNote)}</p>` : ""}
        ${b.suggestions.length ? `<ul class="cb-posts cb-suggestions">${b.suggestions.map(x => `<li data-cb-sgn="${esc(x.id)}">
          ${x.image ? `<img alt="" src="${esc(x.image)}">` : `<span class="cb-nopic" aria-hidden="true"></span>`}
          <div class="cb-post-main"><strong>${esc(x.title || x.text || "Background photo")}</strong>${x.title && x.text ? `<span>${esc(x.text)}</span>` : ""}<small>${esc(kindLabel(x.kind))} · suggested</small></div>
          <div class="cb-acts"><button type="button" class="btn btn-small btn-primary" data-cb-use>Use</button><button type="button" class="btn btn-small btn-ghost" data-cb-dismiss>Dismiss</button></div></li>`).join("")}</ul>` : ""}
      </div>

      <h3>Posts</h3>
      ${b.posts.length ? `<ul class="cb-posts">${b.posts.slice().reverse().map(p => `<li data-cb-post="${esc(p.id)}" class="${p.until && p.until < now ? "is-ended" : ""}">
        ${p.image ? `<img alt="" src="${esc(p.image)}">` : `<span class="cb-nopic" aria-hidden="true"></span>`}
        <div class="cb-post-main"><strong>${esc(p.title || p.text || "Background photo")}</strong>${p.title && p.text ? `<span>${esc(p.text)}</span>` : ""}
          <small>${esc(kindLabel(p.kind))}${p.by === "ai" ? " · picked by the AI" : ""} · ${esc(when(p))} · ${esc(p.channels.map(c => (ChannelBoard.CHANNELS.find(x => x.id === c) || {}).label || c).join(", "))}</small></div>
        <div class="cb-acts"><button type="button" class="btn btn-small" data-cb-edit>Change</button><button type="button" class="btn btn-small btn-ghost" data-cb-drop aria-label="Remove the post ${esc(p.title || p.text || p.id)}">Remove</button></div>
      </li>`).join("")}</ul>` : `<p class="muted">No posts yet. Add the first one below.</p>`}
      <fieldset class="cb-form" data-cb-postform><legend>${ed ? `Change ${esc(ed.id)}` : "Add a post"}</legend>
        <label>Kind <select data-cb-kind>${ChannelBoard.KINDS.map(k => `<option value="${k.id}"${(ed ? ed.kind : "announcement") === k.id ? " selected" : ""}>${esc(k.label)}</option>`).join("")}</select></label>
        <label>Title <input type="text" data-cb-title maxlength="80" value="${esc(ed ? ed.title : "")}" placeholder="e.g. Eggs are back Saturday"></label>
        <label>Text <input type="text" data-cb-text maxlength="400" value="${esc(ed ? ed.text : "")}" placeholder="One or two short lines"></label>
        <label>Picture <input type="file" accept="image/*" data-cb-file></label>
        ${picture || (ed && ed.image) ? `<p class="cb-pic"><img alt="The post's picture" src="${esc(picture || ed.image)}"> <button type="button" class="btn btn-small btn-ghost" data-cb-nopic>No picture</button></p>` : ""}
        <label>First day <input type="date" data-cb-from value="${esc(ed ? ed.from : "")}"></label>
        <label>Last day <input type="date" data-cb-until value="${esc(ed ? ed.until : "")}"></label>
        <p class="field-hint">Leave the days empty to play it until you remove it. A post stops playing by itself after its last day.</p>
        <div class="cb-channels" role="group" aria-label="Plays on">Plays on ${ChannelBoard.CHANNELS.map(c => `<label><input type="checkbox" data-cb-channel="${c.id}"${(ed ? ed.channels.includes(c.id) : c.id !== "home") ? " checked" : ""}> ${esc(c.label)}</label>`).join("")}</div>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-cb-addpost>${ed ? "Save the post" : "Add the post"}</button>${ed ? ` <button type="button" class="btn" data-cb-cancel>Cancel</button>` : ""}
      </fieldset>

      <h3>Price list</h3>
      ${b.prices.length ? `<table class="cb-prices"><thead><tr><th scope="col">Item</th><th scope="col">Price</th><th scope="col">Sold out</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead><tbody>${b.prices.map(p => `<tr data-cb-price="${esc(p.id)}">
        <th scope="row">${esc(p.item)}${p.note ? `<small>${esc(p.note)}</small>` : ""}</th><td>${esc(ChannelBoard.priceText({ ...p, soldOut: false }))}</td>
        <td><input type="checkbox" data-cb-sold aria-label="${esc(p.item)} is sold out"${p.soldOut ? " checked" : ""}></td>
        <td><button type="button" class="btn btn-small btn-ghost" data-cb-dropprice aria-label="Remove ${esc(p.item)}">Remove</button></td></tr>`).join("")}</tbody></table>` : `<p class="muted">No prices yet.</p>`}
      <fieldset class="cb-form cb-priceform"><legend>Add or change a price</legend>
        <label>Item <input type="text" data-cb-item maxlength="60" placeholder="e.g. Eggs"></label>
        <label>Price <input type="text" inputmode="decimal" data-cb-priceval placeholder="5.00"></label>
        <label>For each <input type="text" data-cb-unit maxlength="20" placeholder="dozen, lb, each"></label>
        <label>Note <input type="text" data-cb-note maxlength="80" placeholder="e.g. Brown and white"></label>
        <button type="button" class="btn btn-primary" data-cb-addprice>Save the price</button>
        <p class="field-hint">Saving an item that's already listed changes its price.</p>
      </fieldset>

      <h3>Hours</h3>
      <p class="cb-open${open.open ? " is-open" : ""}" role="status">${open.set ? esc(open.text) : "No hours kept. Channels won't say open or closed."}</p>
      <table class="cb-hours"><tbody>${[1, 2, 3, 4, 5, 6, 0].map(d => { const h = b.hours.find(x => x.day === d); return `<tr data-cb-day="${d}"><th scope="row">${ChannelBoard.DAYS[d]}</th>
        <td><input type="time" data-cb-open aria-label="${ChannelBoard.DAYS[d]} opens" value="${h ? h.open : ""}"></td><td>to</td>
        <td><input type="time" data-cb-close aria-label="${ChannelBoard.DAYS[d]} closes" value="${h ? h.close : ""}"></td><td class="muted">${h ? "" : "Closed"}</td></tr>`; }).join("")}</tbody></table>
      <fieldset class="cb-form cb-closeform"><legend>A day closed</legend>
        <label>Day <input type="date" data-cb-closeday></label>
        <label>Why (shown on the screen) <input type="text" data-cb-closenote maxlength="80" placeholder="e.g. County fair"></label>
        <button type="button" class="btn" data-cb-addclose>Add</button>
      </fieldset>
      ${b.closures.length ? `<ul class="cb-closures">${b.closures.map(c => `<li data-cb-closure="${esc(c.date)}">${esc(c.date)}${c.note ? ` · ${esc(c.note)}` : ""} <button type="button" class="btn btn-small btn-ghost" data-cb-dropclose aria-label="Remove the closed day ${esc(c.date)}">Remove</button></li>`).join("")}</ul>` : ""}

      <h3>Scan card</h3>
      <p class="cb-intro">A web address people can scan from the screen with their phone: a way to pay, your website, a sign-up form. It plays on the Farm stand and Waiting room channels.</p>
      <fieldset><legend class="sr-only">Scan card</legend>
        <label>What it says <input type="text" data-cb-linklabel maxlength="60" value="${esc(b.link ? b.link.label : "")}" placeholder="Scan to pay"></label>
        <label>Web address <input type="text" data-cb-linkurl maxlength="300" inputmode="url" autocomplete="off" value="${esc(b.link ? b.link.url : "")}" placeholder="https://…"></label>
        ${linkError ? `<p class="notice-error" role="alert">${esc(linkError)}</p>` : ""}
        <div class="cb-play-row cb-pic"><button type="button" class="btn" data-cb-linksave>${b.link ? "Save the Scan card" : "Add the Scan card"}</button>${b.link ? `<button type="button" class="btn" data-cb-linkoff>Take it off</button>` : ""}</div>
      </fieldset>

      <h3>History</h3>
      ${(() => { const rows = ChannelBoard.history(caseData, { item: histItem }); const all = ChannelBoard.history(caseData); const items = [...new Set(all.map(e => e.item).filter(Boolean))].slice(0, 200);
        return all.length ? `<p class="cb-intro">What the board offered, at what price, and when. It stays in your records and never shows on a screen.</p>
        <div class="cb-play-row"><label>Show <select data-cb-histitem><option value="">Everything</option>${items.map(x => `<option value="${esc(x)}"${x === histItem ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
          <button type="button" class="btn" data-cb-histcsv>Download as a spreadsheet (CSV)</button></div>
        <table class="cb-history"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Item</th><th scope="col">Detail</th><th scope="col">How</th></tr></thead>
          <tbody>${rows.slice(0, 60).map(e => `<tr><td>${esc(new Date(e.at).toLocaleString())}</td><td>${esc(e.label)}</td><td>${esc(e.item)}</td><td>${esc(e.detail)}</td><td>${esc(e.byLabel)}</td></tr>`).join("")}</tbody></table>
        ${rows.length > 60 ? `<p class="field-hint">Showing the newest 60 of ${rows.length}. The download has them all.</p>` : ""}` : `<p class="muted">Nothing yet. Each post, price change and sold out is kept here with its date.</p>`; })()}`;
  };
  // Play it (#1306): the Farm stand channel in a window on this computer, or on another screen with its own link
  const playHtml = () => PublicChannels.GENRES.map(g => {
    const l = links[g.id];
    return `<div class="cb-genre" data-cb-genre="${g.id}"><p><strong>${esc(g.label)}</strong> <span class="muted">${esc(g.about)}</span></p>
      <div class="cb-play-row"><button type="button" class="btn btn-primary" data-cb-window>Open the ${esc(g.label)} channel window</button>
      ${window.IS_DEMO ? "" : l && l.on ? `<button type="button" class="btn" data-cb-copy>Copy the link</button><button type="button" class="btn btn-ghost" data-cb-off>Turn the link off</button>` : `<button type="button" class="btn" data-cb-link>Play on another screen</button>`}</div>
      ${l && l.on ? `<p class="cb-link"><a href="${esc(l.url)}" target="_blank" rel="noopener" class="cb-url">${esc(l.url)}</a></p>
        <p class="field-hint">Open this address on that screen's browser. No sign-in is needed there. ${g.household ? "It shows this board and the names and dates in Dates and renewals, so keep the address in the household." : "It shows only what's on this board, and anyone with the address can see it."}${l.loopbackOnly ? " Right now it only works on this computer: turn on the phone and network link first." : ""}</p>` : ""}
      ${l && l.error ? `<p class="notice-error" role="alert">${esc(l.error)}</p>` : ""}</div>`;
  }).join("");
  const links = {};
  const drawPlay = () => { const el = content.querySelector("[data-cb-play]"); if (el) el.innerHTML = playHtml(); };
  const api = async (genre, method) => {
    try {
      const res = await fetch(`/api/channel/public/${genre}`, { method, headers: { "Content-Type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}) });
      const out = await res.json().catch(() => ({}));
      links[genre] = res.ok ? out : { on: false, error: out.error || "Couldn't reach SuperSuit for the link." };
    } catch { links[genre] = { on: false, error: "Couldn't reach SuperSuit for the link." }; }
    drawPlay();
  };
  render();
  if (!window.IS_DEMO) PublicChannels.GENRES.forEach(g => api(g.id, "GET"));

  const saved = () => { saveCaseState(); render(); if (window.caseChannelBus && window.caseChannelGenre) caseChannelSend(); pushStandConfig(); };
  const q = sel => content.querySelector(sel);
  content.addEventListener("change", async e => {
    const t = e.target;
    if (t.matches("[data-cb-name]")) { ChannelBoard.state(caseData).name = t.value; saveCaseState(); return; }
    if (t.matches("[data-cb-tagline]")) { ChannelBoard.state(caseData).tagline = t.value; saveCaseState(); return; }
    if (t.matches("[data-cb-histitem]")) { histItem = t.value; render(); return; }
    if (t.matches("[data-cb-look]")) { ChannelBoard.state(caseData).look = t.value; saved(); return; }
    if (t.matches("[data-cb-accent]")) { ChannelBoard.state(caseData).accent = t.value; saved(); return; }
    if (t.matches("[data-cb-logo]")) {
      const url = await channelBoardPicture(t.files && t.files[0], [[320, 0.85], [240, 0.75], [160, 0.6]]);
      if (!url || url.length > 200000) { notify("That logo couldn't be read. Try a smaller JPEG or PNG.", "error"); return; }
      ChannelBoard.state(caseData).logo = url; saved(); return;
    }
    if (t.matches("[data-cb-file]")) {
      // keep what's typed so far while the picture is read
      const typed = { kind: q("[data-cb-kind]").value, title: q("[data-cb-title]").value, text: q("[data-cb-text]").value, from: q("[data-cb-from]").value, until: q("[data-cb-until]").value };
      picture = await channelBoardPicture(t.files && t.files[0]);
      error = picture ? "" : "That picture couldn't be read. Try a JPEG or PNG.";
      render();
      q("[data-cb-kind]").value = typed.kind; q("[data-cb-title]").value = typed.title; q("[data-cb-text]").value = typed.text; q("[data-cb-from]").value = typed.from; q("[data-cb-until]").value = typed.until;
      return;
    }
    if (t.matches("[data-cb-auto]")) { ChannelBoard.state(caseData).auto = t.checked; saved(); return; }
    if (t.matches("[data-cb-sold]")) { ChannelBoard.editPrice(caseData, t.closest("[data-cb-price]").dataset.cbPrice, { soldOut: t.checked }); saved(); return; }
    const day = t.closest("[data-cb-day]");
    if (day) {
      const o = day.querySelector("[data-cb-open]").value, c = day.querySelector("[data-cb-close]").value;
      if ((o && c) || (!o && !c)) {
        const r = ChannelBoard.setHours(caseData, Number(day.dataset.cbDay), o, c);
        if (r.error) { notify(r.error, "error"); return; }
        saved();
      }
    }
  });
  content.addEventListener("click", e => {
    const t = e.target;
    const genre = t.closest("[data-cb-genre]");
    if (genre) {
      const g = genre.dataset.cbGenre;
      if (t.closest("[data-cb-window]")) { caseChannelStart(); window.caseChannelGenre = g; if (openCaseChannelWindow()) caseChannelSend(); return; }
      if (t.closest("[data-cb-link]")) { api(g, "POST"); return; }
      if (t.closest("[data-cb-off]")) { api(g, "DELETE"); return; }
      if (t.closest("[data-cb-copy]")) { navigator.clipboard?.writeText(links[g].url).then(() => notify("Link copied.", "success"), () => notify("Couldn't copy. Select the address and copy it.", "error")); return; }
    }
    if (t.closest("[data-cb-fill]") && !filling) {
      filling = "Looking…"; fillNote = ""; render();
      fillChannelBoard({ onProgress: (n, of) => { filling = `Looking at picture ${n} of ${of}…`; const b = content.querySelector("[data-cb-fill]"); if (b) b.textContent = filling; } }).then(r => {
        filling = "";
        const made = r.photos + r.drafts;
        fillNote = !r.looked && !r.drafts ? "Nothing new to look at. Add photos to your records or harvest lines to the farm log, and try again."
          : `Looked at ${r.looked} picture${r.looked === 1 ? "" : "s"}${r.byModel ? "" : " by file name (no AI model is connected)"}. ${made ? `${r.photos} photo${r.photos === 1 ? "" : "s"} and ${r.drafts} post${r.drafts === 1 ? "" : "s"} ${r.waiting ? "are waiting below for you to use or dismiss" : "went on the board"}.` : "None suited the screen."}`;
        render();
      });
      return;
    }
    const sgn = t.closest("[data-cb-sgn]");
    if (sgn && t.closest("[data-cb-use]")) { const r = ChannelBoard.useSuggestion(caseData, sgn.dataset.cbSgn); if (r.error) notify(r.error, "error"); saved(); return; }
    if (sgn && t.closest("[data-cb-dismiss]")) { ChannelBoard.dismissSuggestion(caseData, sgn.dataset.cbSgn); saved(); return; }
    const post = t.closest("[data-cb-post]");
    if (post && t.closest("[data-cb-drop]")) { checkpointCase?.("Removed a channel board post"); ChannelBoard.removePost(caseData, post.dataset.cbPost); if (editing === post.dataset.cbPost) editing = ""; saved(); return; }
    if (post && t.closest("[data-cb-edit]")) { editing = post.dataset.cbPost; picture = ""; error = ""; render(); q("[data-cb-title]").focus(); return; }
    if (t.closest("[data-cb-linkoff]")) { ChannelBoard.setLink(caseData, { url: "" }); linkError = ""; saved(); return; }
    if (t.closest("[data-cb-linksave]")) {
      setChannelBoardLink(content.querySelector("[data-cb-linkurl]").value, content.querySelector("[data-cb-linklabel]").value).then(r => {
        linkError = r.error || "";
        if (r.error) render(); else saved();
      });
      return;
    }
    if (t.closest("[data-cb-histcsv]")) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([ChannelBoard.historyCsv(caseData)], { type: "text/csv" }));
      a.download = "channel-board-history.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return;
    }
    if (t.closest("[data-cb-nologo]")) { delete ChannelBoard.state(caseData).logo; saved(); return; }
    if (t.closest("[data-cb-cancel]")) { editing = ""; picture = ""; error = ""; render(); return; }
    if (t.closest("[data-cb-nopic]")) { picture = ""; if (editing) ChannelBoard.editPost(caseData, editing, { image: "" }); saved(); return; }
    if (t.closest("[data-cb-addpost]")) {
      const fields = { kind: q("[data-cb-kind]").value, title: q("[data-cb-title]").value, text: q("[data-cb-text]").value, from: q("[data-cb-from]").value, until: q("[data-cb-until]").value,
        channels: [...content.querySelectorAll("[data-cb-channel]:checked")].map(x => x.dataset.cbChannel) };
      if (picture) fields.image = picture;
      if (!fields.channels.length) { error = "Pick at least one channel for it to play on."; render(); return; }
      const r = editing ? ChannelBoard.editPost(caseData, editing, fields) : ChannelBoard.addPost(caseData, fields);
      if (r.error) { error = r.error; render(); return; }
      error = ""; picture = ""; editing = ""; saved();
      return;
    }
    if (t.closest("[data-cb-addprice]")) {
      const r = ChannelBoard.addPrice(caseData, { item: q("[data-cb-item]").value, price: q("[data-cb-priceval]").value, unit: q("[data-cb-unit]").value, note: q("[data-cb-note]").value });
      if (r.error) { notify(r.error, "error"); return; }
      saved();
      return;
    }
    const price = t.closest("[data-cb-price]");
    if (price && t.closest("[data-cb-dropprice]")) { ChannelBoard.removePrice(caseData, price.dataset.cbPrice); saved(); return; }
    if (t.closest("[data-cb-addclose]")) {
      const r = ChannelBoard.setClosure(caseData, q("[data-cb-closeday]").value, q("[data-cb-closenote]").value);
      if (r.error) { notify(r.error, "error"); return; }
      saved();
      return;
    }
    const closure = t.closest("[data-cb-closure]");
    if (closure && t.closest("[data-cb-dropclose]")) { ChannelBoard.removeClosure(caseData, closure.dataset.cbClosure); saved(); }
  });
  return done;
};
