// Check, a companion app (issue #1229), served at /companion/companion-check.js for companion.html. To check on the
// phone: one field a reader filled in at a time, its value and its page, with Right, Fix and Skip. The batch comes
// from SuperSuit (To check → Send the next ones to my phone) as this app's settings; the pages are fetched once and
// kept in this phone's storage (IndexedDB), so checking works with no signal. Each answer waits on the phone and goes
// to SuperSuit's inbox; nothing in the case changes until the answers are accepted there.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let batch = read("batch", {});
  let fixing = false;

  // ---- Page images kept on this phone ----
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(`supersuit-check-${Companion.token}`, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pages");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction("pages", mode); const out = fn(t.objectStore("pages")); t.oncomplete = () => resolve(out && out.result); t.onerror = () => reject(t.error); }); };
  const keptIds = async () => (await tx("readonly", s => s.getAllKeys()).catch(() => [])) || [];
  const pageBlob = id => tx("readonly", s => s.get(Number(id))).catch(() => null);
  async function keepPages() {
    const want = CompanionApps.packetPages(batch);
    const have = new Set((await keptIds()).map(Number));
    const stale = [...have].filter(id => !want.includes(id));
    if (stale.length) await tx("readwrite", s => stale.forEach(id => s.delete(id))).catch(() => {});
    for (const id of want.filter(id => !have.has(id))) {
      try {
        const r = await fetch(`/api/a/${Companion.token}/packet/${id}`);
        if (!r.ok) continue;
        const blob = await r.blob();
        await tx("readwrite", s => s.put(blob, id));
      } catch { break; }   // no signal: next time
    }
    draw();
  }

  // ---- Which fields are left: answered ones are gone, skipped ones go to the end ----
  const answered = () => new Set(read(`answered-${batch.key}`, []));
  const skipped = () => read(`skipped-${batch.key}`, []);
  function left() {
    const done = answered(), sk = skipped();
    const items = (batch.items || []).filter(x => !done.has(x.id));
    return items.filter(x => !sk.includes(x.id)).concat(sk.map(id => items.find(x => x.id === id)).filter(Boolean));
  }

  // Marks the first place the page has the value; with a second list (the other reader's), that one too, in its own colour
  function marked(text, needles, other) {
    let html = esc(text);
    const once = (list, cls) => {
      for (const n of [...(list || [])].sort((a, b) => b.length - a.length)) {
        const re = new RegExp(esc(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        const parts = html.split(/(<mark[^>]*>.*?<\/mark>)/);
        const i = parts.findIndex(p => !p.startsWith("<mark") && re.test(p));
        if (i >= 0) { parts[i] = parts[i].replace(re, m => `<mark${cls ? ` class="${cls}"` : ""}>${m}</mark>`); html = parts.join(""); return; }
      }
    };
    once(needles, "");
    if (other) once(other, "ck-mark-alt");
    return html;
  }

  let shownUrl = "";
  async function draw() {
    if (!batch.items || !batch.items.length) {
      box.innerHTML = `<p class="ck-empty">Nothing to check on this phone yet. In SuperSuit on your computer, open <strong>To check</strong> and choose <strong>Send the next ones to my phone</strong>. Then open this app once with signal.</p>`;
      return;
    }
    const items = left(), total = batch.items.length;
    if (!items.length) {
      box.innerHTML = `<p class="ck-done">All ${total} checked ✓</p><p class="ck-hint">Your answers go to SuperSuit when there's signal. Accept them there in Phone apps. Send more from To check when you like.</p>`;
      return;
    }
    const x = items[0];
    const blob = x.page ? await pageBlob(x.page) : null;
    if (shownUrl) URL.revokeObjectURL(shownUrl);
    shownUrl = blob ? URL.createObjectURL(blob) : "";
    const input = x.type === "date" ? `type="date"` : x.type === "money" || x.type === "number" ? `inputmode="decimal"` : "";
    box.innerHTML = `
      <p class="ck-count">${total - items.length + 1} of ${total}${batch.caseTitle ? ` · ${esc(batch.caseTitle)}` : ""}</p>
      <div class="ck-field" data-ck="${esc(x.id)}">
        <p class="ck-area">${esc(x.area)}${x.cite ? ` · ${esc(x.cite)}` : ""}</p>
        <p class="ck-label">${esc(x.label)}</p>
        <p class="ck-value">${esc(x.shown)}</p>
        ${x.quote ? `<p class="ck-quote">Read from: “${esc(x.quote)}”</p>` : ""}
        ${x.alt ? `<p class="ck-alt">The readers disagree. ${x.altBy === "model" ? "The AI model" : "The page's text"} read <strong>${esc(x.alt)}</strong></p>` : ""}
      </div>
      ${shownUrl ? `<div class="ck-page"><img src="${shownUrl}" alt="The page ${esc(x.label)} was read from"></div>` : x.page ? `<p class="ck-hint">This page isn't on the phone yet. Open the app once with signal.</p>` : ""}
      ${x.text ? `<pre class="ck-text">${marked(x.text, x.needles, x.alt ? x.altNeedles : null)}</pre>` : ""}
      ${fixing ? `<form class="ck-fix" id="ckFix"><label>What the page says <input id="ckValue" ${input} value="${esc(x.type === "date" ? "" : x.shown)}" autocomplete="off"></label>
          <div class="ck-buttons"><button type="submit" class="btn btn-primary">Save</button><button type="button" class="btn" data-ck-cancel>Cancel</button></div></form>`
        : `<div class="ck-buttons"><button type="button" class="btn btn-primary" data-ck-right>Right</button>${x.alt ? `<button type="button" class="btn" data-ck-other>It says ${esc(x.alt)}</button>` : ""}<button type="button" class="btn" data-ck-fix>Fix</button><button type="button" class="btn" data-ck-skip>Skip</button></div>`}`;
    if (fixing) document.getElementById("ckValue")?.focus();
  }

  async function answer(how, value, other = false) {
    const x = left()[0];
    if (!x) return;
    await Companion.save({ kind: "checked", title: how === "fixed" ? `${x.label}: fixed to ${value} (read as ${x.shown})` : `${x.label}: ${x.shown} is right`, text: "",
      meta: { fieldId: x.id, how, value: how === "fixed" ? value : "", shown: x.shown, label: x.label, cite: x.cite, ...(other ? { other: true } : {}) } });
    write(`answered-${batch.key}`, [...answered(), x.id]);
    write(`skipped-${batch.key}`, skipped().filter(id => id !== x.id));
    fixing = false;
    draw();
  }

  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-ck-right")) return answer("right");
    if (b.hasAttribute("data-ck-other")) { const x = left()[0]; if (x && x.alt) return answer("fixed", x.alt, true); }
    if (b.hasAttribute("data-ck-fix")) { fixing = true; return draw(); }
    if (b.hasAttribute("data-ck-cancel")) { fixing = false; return draw(); }
    if (b.hasAttribute("data-ck-skip")) {
      const x = left()[0];
      if (x) write(`skipped-${batch.key}`, [...skipped().filter(id => id !== x.id), x.id]);
      return draw();
    }
  });
  box.addEventListener("submit", ev => {
    ev.preventDefault();
    const v = String(document.getElementById("ckValue")?.value || "").trim();
    if (!v) return;
    answer("fixed", v);
  });

  // The batch sent from SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config) return;
    const changed = JSON.stringify(out.config) !== JSON.stringify(batch);
    batch = out.config;
    write("batch", batch);
    if (changed) { fixing = false; draw(); }
    if (batch.items) keepPages();
  }).catch(() => {});
  draw();
})();
