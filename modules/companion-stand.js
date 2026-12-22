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
    <p class="phone-upload-note">Works with no signal: it saves here and sends when you're back. The screen changes once SuperSuit on the computer has it, usually within a minute.</p>`;
  const $ = id => document.getElementById(id);
  const say = (id, msg) => { $(id).textContent = msg; $(id).hidden = !msg; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const cents = v => { const t = String(v || "").replace(/[$,\s]/g, ""); return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null; };

  function drawPrices() {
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
  const waits = document.querySelector(".cp-owner-only");
  if (waits && /nothing goes into your case/.test(waits.textContent)) waits.textContent = "What you send goes on your channel board when SuperSuit on your computer next looks, with no step there. It changes nothing else in your records.";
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
