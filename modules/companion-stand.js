// Stand board, a companion app (#1314), served at /companion/companion-stand.js for companion.html. At the stand:
// post a photo and a line on the public screen, tap an item to mark it sold out or back, change a price. What it
// sends changes only the channel board in SuperSuit. The price list comes with the app's settings and is kept on the
// phone for no signal. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const store = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${store}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${store}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let board = read("board", { name: "", prices: [] });
  let photo = null;
  const KINDS = [["fresh", "Fresh today"], ["special", "Special"], ["announcement", "Announcement"]];

  box.innerHTML = `
    <fieldset class="ex-pick"><legend>Sold</legend>
      <p class="phone-upload-note">Tap an item for each one sold, then record it. It goes to your sales log in SuperSuit.</p>
      <ul id="sbSold" class="sb-prices sb-sold"></ul>
      <div class="fm-kinds" role="radiogroup" aria-label="Paid by">${[["cash", "Cash"], ["card", "Card"], ["other", "Other"]].map(([k, l], i) => `<label class="ex-choice"><input type="radio" name="sbPaid" value="${k}"${i === 0 ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
      <p id="sbSoldTotal" class="sb-total" aria-live="polite"></p>
      <button type="button" id="sbRecord" class="phone-upload-button phone-upload-primary sc-save" disabled>Record the sale</button>
      <p id="sbDay" class="phone-upload-note"></p>
    </fieldset>
    <fieldset class="ex-pick"><legend>Post on the screen</legend>
      <div class="fm-kinds" role="radiogroup" aria-label="Kind of post">${KINDS.map(([k, l], i) => `<label class="ex-choice"><input type="radio" name="sbKind" value="${k}"${i === 0 ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
      <label class="sc-field">Title <input type="text" id="sbTitle" maxlength="80" autocomplete="off" placeholder="Strawberries"></label>
      <label class="sc-field">A line under it <input type="text" id="sbText" maxlength="400" autocomplete="off" placeholder="Picked this morning"></label>
      <label class="sb-check"><input type="checkbox" id="sbToday" checked> Today only</label>
      <label class="phone-upload-button">Take a photo<input type="file" id="sbShot" accept="image/*" capture="environment" hidden></label>
      <p id="sbCount" class="phone-upload-note" hidden></p>
      <p id="sbError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="sbPost" class="phone-upload-button phone-upload-primary sc-save">Post it</button>
    </fieldset>
    <fieldset class="ex-pick"><legend>Prices</legend>
      <ul id="sbPrices" class="sb-prices"></ul>
      <div class="sc-row"><label class="sc-field">Item <input type="text" id="sbItem" maxlength="60" autocomplete="off" list="sbItems" placeholder="Eggs"></label><datalist id="sbItems"></datalist>
        <label class="sc-field">Price <input type="text" id="sbPrice" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="5.00"></label>
        <label class="sc-field">For each <input type="text" id="sbUnit" maxlength="20" autocomplete="off" placeholder="dozen"></label></div>
      <p id="sbPriceError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="sbSetPrice" class="phone-upload-button">Save the price</button>
    </fieldset>
    <p class="phone-upload-note">Works with no signal: it saves here and sends when you're back. The screen changes within a minute of it arriving.</p>`;
  const $ = id => document.getElementById(id);
  const say = (id, msg) => { $(id).textContent = msg; $(id).hidden = !msg; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const cents = v => { const t = String(v || "").replace(/[$,\s]/g, ""); return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null; };

  // ---- Sold: a tally per item, recorded as one sale per item; today's count is kept on this phone ----
  let tally = {};                                  // item (lower case) -> how many in the sale being rung up
  let day = read("day", { on: "", n: 0, c: 0 });   // what this phone recorded today
  const centsOf = p => { const m = /\$([\d,]+(?:\.\d{1,2})?)/.exec(String(p.price || "")); return m ? Math.round(Number(m[1].replace(/,/g, "")) * 100) : null; };
  const money = c => `$${(c / 100).toFixed(2)}`;
  function drawSold() {
    const rows = board.prices.filter(p => centsOf(p) != null);
    $("sbSold").innerHTML = rows.length ? rows.map(p => { const n = tally[p.item.toLowerCase()] || 0; return `<li><span><strong>${esc(p.item)}</strong> <small>${esc(p.price)}</small></span>
      <span class="sb-count"><button type="button" class="phone-upload-button" data-less="${esc(p.item)}" aria-label="One fewer ${esc(p.item)}"${n ? "" : " disabled"}>−</button><b aria-label="${n} ${esc(p.item)}">${n}</b><button type="button" class="phone-upload-button" data-more="${esc(p.item)}" aria-label="One more ${esc(p.item)}">+</button></span></li>`; }).join("")
      : `<li class="phone-upload-note">Add prices below to tap what sold.</li>`;
    const total = rows.reduce((t, p) => t + (tally[p.item.toLowerCase()] || 0) * centsOf(p), 0), n = rows.reduce((t, p) => t + (tally[p.item.toLowerCase()] || 0), 0);
    $("sbSoldTotal").textContent = n ? `This sale: ${money(total)}` : "";
    $("sbRecord").disabled = !n;
    if (day.on !== today()) day = { on: today(), n: 0, c: 0 };
    $("sbDay").textContent = day.n ? `Recorded on this phone today: ${day.n} item${day.n === 1 ? "" : "s"}, ${money(day.c)}.` : "";
  }

  function drawPrices() {
    drawSold();
    $("sbPrices").innerHTML = board.prices.length ? board.prices.map((p, i) => `<li class="${p.soldOut ? "is-out" : ""}"><span><strong>${esc(p.item)}</strong> <small>${esc(p.soldOut ? "Sold out" : p.price)}</small></span>
      <button type="button" class="phone-upload-button" data-i="${i}" aria-pressed="${p.soldOut ? "true" : "false"}">${p.soldOut ? "Back in" : "Sold out"}</button></li>`).join("")
      : `<li class="phone-upload-note">No prices yet. Add the first one below.</li>`;
    $("sbItems").innerHTML = board.prices.map(p => `<option value="${esc(p.item)}"></option>`).join("");
  }

  $("sbShot").addEventListener("change", e => {
    photo = e.target.files && e.target.files[0] ? e.target.files[0] : null;
    say("sbCount", photo ? "Photo attached ✓" : "");
  });
  // this app's note: what it sends goes on the channel board as it arrives, and nowhere else
  const waits = [...document.querySelectorAll(".cp-owner-only")].find(el => /nothing goes into your case/.test(el.textContent));
  if (waits) waits.textContent = "Posts and prices go on your channel board with no step in SuperSuit. Sales wait in SuperSuit (Phone apps) until you add them to your sales log.";
  $("sbTitle").addEventListener("input", () => say("sbError", ""));
  $("sbText").addEventListener("input", () => say("sbError", ""));
  $("sbItem").addEventListener("input", () => say("sbPriceError", ""));
  box.addEventListener("change", e => { if (e.target.name === "sbKind") $("sbToday").checked = e.target.value === "fresh"; });

  $("sbPost").addEventListener("click", async () => {
    const title = $("sbTitle").value.trim(), text = $("sbText").value.trim();
    if (!title && !text) return say("sbError", "Write a title or a line.");
    say("sbError", "");
    const kind = (box.querySelector("input[name=sbKind]:checked") || {}).value || "fresh";
    $("sbPost").disabled = true;
    await Companion.save({ kind: "boardpost", title, text, meta: { postKind: kind, until: $("sbToday").checked ? today() : "" } }, photo ? [photo] : []);
    $("sbPost").disabled = false;
    $("sbTitle").value = ""; $("sbText").value = ""; $("sbShot").value = ""; photo = null; say("sbCount", "");
  });

  $("sbPrices").addEventListener("click", async e => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    const p = board.prices[Number(b.dataset.i)];
    if (!p) return;
    p.soldOut = !p.soldOut;
    write("board", board); drawPrices();
    await Companion.save({ kind: "boardprice", title: `${p.item}: ${p.soldOut ? "sold out" : "back in"}`, meta: { item: p.item, soldOut: p.soldOut ? "1" : "0" } }, []);
  });

  $("sbSold").addEventListener("click", e => {
    const b = e.target.closest("button[data-more], button[data-less]");
    if (!b) return;
    const k = (b.dataset.more || b.dataset.less).toLowerCase();
    tally[k] = Math.max(0, Math.min(999, (tally[k] || 0) + (b.dataset.more ? 1 : -1)));
    drawSold();
  });
  $("sbRecord").addEventListener("click", async () => {
    const paid = (box.querySelector("input[name=sbPaid]:checked") || {}).value || "cash";
    const lines = board.prices.filter(p => centsOf(p) != null && tally[p.item.toLowerCase()] > 0).map(p => ({ p, n: tally[p.item.toLowerCase()], c: centsOf(p) }));
    if (!lines.length) return;
    tally = {};
    if (day.on !== today()) day = { on: today(), n: 0, c: 0 };
    lines.forEach(l => { day.n += l.n; day.c += l.n * l.c; });
    write("day", day); drawSold();
    $("sbRecord").disabled = true;
    for (const l of lines) await Companion.save({ kind: "sale", title: `Sold ${l.n} × ${l.p.item}: ${money(l.n * l.c)}`, meta: { item: l.p.item, qty: l.n, price: (l.c / 100).toFixed(2), unit: l.p.unit || "", paid, on: today() } }, []);
    drawSold();
  });

  $("sbSetPrice").addEventListener("click", async () => {
    const item = $("sbItem").value.trim(), unit = $("sbUnit").value.trim(), c = cents($("sbPrice").value);
    if (!item) return say("sbPriceError", "Name the item.");
    if (c == null) return say("sbPriceError", "Write the price as a number, like 4.50.");
    say("sbPriceError", "");
    const shown = `$${(c / 100).toFixed(2)}${unit ? (/^each$/i.test(unit) ? " each" : ` / ${unit}`) : ""}`;
    const had = board.prices.find(p => p.item.toLowerCase() === item.toLowerCase());
    if (had) { had.price = shown; had.unit = unit; had.soldOut = false; } else board.prices.push({ item, price: shown, unit, soldOut: false });
    write("board", board); drawPrices();
    $("sbItem").value = ""; $("sbPrice").value = ""; $("sbUnit").value = "";
    await Companion.save({ kind: "boardprice", title: `${item}: ${shown}`, meta: { item, price: (c / 100).toFixed(2), unit } }, []);
  });

  // The price list as SuperSuit has it, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.prices)) return;
    board = { name: out.config.name || "", prices: out.config.prices };
    write("board", board); drawPrices();
  }).catch(() => {});
  drawPrices();
})();
