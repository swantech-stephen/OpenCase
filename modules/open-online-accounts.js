// Online accounts (#460): the window that checks public sites for accounts under a person's usernames or email,
// saves each search with its date and how each answer was read, and turns a hit into a Research finding, a captured
// exhibit or a watched page. Logic in online-accounts.js; the checks run on the server (/api/online-accounts).
window.onlineAccountSites = function onlineAccountSites(next) {
  const key = "opencase.onlineSites";
  if (Array.isArray(next)) { localStorage.setItem(key, JSON.stringify(next)); return next; }
  try { const v = JSON.parse(localStorage.getItem(key) || "null"); if (Array.isArray(v)) return v; } catch {}
  return OnlineAccounts.SITES.filter(s => s.on).map(s => s.id);
};

window.searchOnlineAccounts = async function searchOnlineAccounts(personId, username) {
  const person = People.list(caseData).find(p => p.id === personId);
  if (!person) return { error: "Person not found." };
  const res = await fetch("/api/online-accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, sites: onlineAccountSites() }) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) return { error: out.error || `HTTP ${res.status}` };
  const { check } = OnlineAccounts.saveCheck(person, out);
  saveCaseState();
  return { check };
};

window.openOnlineAccounts = async function openOnlineAccounts(personId) {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const person = People.list(caseData).find(p => p.id === personId);
  if (!person) return;
  const readOnly = Boolean(window.isSharedReadOnly);
  const wrap = document.createElement("div");
  wrap.className = "oa";
  let busy = "";
  const LABEL = { found: "Account found", missing: "No account", unknown: "Couldn't tell", check: "Check by hand" };
  const savedFinding = url => (person.records || []).find(r => r.url === url);
  const draw = () => {
    const on = new Set(onlineAccountSites());
    const cands = OnlineAccounts.candidates(person);
    const checks = person.onlineChecks || [];
    wrap.innerHTML = `
      <p class="field-hint">Checks public profile pages only, with no sign-in, one site at a time, and only when you press Search. A hit means an account by that name exists; it may belong to someone else, so confirm before relying on it.</p>
      ${readOnly ? "" : `<div class="oa-search" role="search">
        <label for="oa-name">Username or email</label>
        <input id="oa-name" class="field-input" name="username" list="oa-cands" value="${esc(cands[0] || "")}" autocomplete="off">
        <datalist id="oa-cands">${cands.map(c => `<option value="${esc(c)}">`).join("")}</datalist>
        <button type="button" class="btn btn-sm" data-search ${busy ? "disabled" : ""}>${busy ? `Checking ${esc(busy)}…` : "Search"}</button>
      </div>
      ${cands.length > 1 ? `<div class="oa-cands">Try: ${cands.map(c => `<button type="button" class="btn-action" data-try="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
      <details class="oa-sites"><summary>Sites to check (${on.size})</summary><div class="oa-site-list">
        ${OnlineAccounts.SITES.map(s => `<label><input type="checkbox" data-site="${esc(s.id)}" ${on.has(s.id) ? "checked" : ""}> ${esc(s.name)}${s.check === "link" ? ` <span class="muted">(link only)</span>` : ""}</label>`).join("")}
      </div></details>`}
      ${checks.length ? checks.map(c => `<section class="oa-check"><h3>${esc(c.username)} <span class="muted">checked ${esc(String(c.at).replace("T", " ").slice(0, 16))} UTC</span></h3>
        <ul class="oa-results">${c.results.slice().sort((a, b) => ["found", "check", "unknown", "missing"].indexOf(a.result) - ["found", "check", "unknown", "missing"].indexOf(b.result)).map(r => {
          const f = savedFinding(r.url);
          return `<li class="oa-${esc(r.result)}"><span class="oa-tag">${esc(LABEL[r.result] || r.result)}</span> <strong>${esc(r.name)}</strong>
            ${r.result !== "missing" ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a>` : ""} <span class="oa-how">${esc(r.how)}</span>
            ${r.result === "found" && !readOnly ? `<span class="oa-buttons">
              ${f ? `<span class="muted">In Research${f.exhibit ? `, captured as ${esc(f.exhibit)}` : ""}</span>` : `<button type="button" class="btn-action" data-save="${esc(r.url)}" data-name="${esc(r.name)}" data-user="${esc(c.username)}" data-how="${esc(r.how)}" data-at="${esc(c.at)}">Save to Research</button>`}
              ${f && f.exhibit ? "" : `<button type="button" class="btn-action" data-capture="${esc(r.url)}" data-name="${esc(r.name)}" data-user="${esc(c.username)}" data-how="${esc(r.how)}" data-at="${esc(c.at)}">Capture page</button>`}
              <button type="button" class="btn-action" data-watch="${esc(r.url)}" data-name="${esc(r.name)}">Watch</button></span>` : ""}</li>`;
        }).join("")}</ul></section>`).join("") : `<p class="muted">No searches yet.</p>`}`;
  };
  const finding = b => {
    const out = PublicRecords.addFinding(person, { kind: "account", source: `Online account check (${b.dataset.name})`, title: `${b.dataset.name} account "${b.dataset.user}"`,
      summary: `Checked ${String(b.dataset.at).slice(0, 10)}: ${b.dataset.how}`, url: b.dataset.save || b.dataset.capture });
    return out.finding;
  };
  wrap.addEventListener("change", ev => {
    if (!ev.target.matches("[data-site]")) return;
    onlineAccountSites([...wrap.querySelectorAll("[data-site]:checked")].map(i => i.dataset.site));
    draw();
  });
  const run = async username => {
    const clean = OnlineAccounts.cleanUsername(username);
    if (!clean) return notify("Give a username (letters, numbers, . _ -) or an email address.", "error");
    busy = clean; draw();
    const out = await searchOnlineAccounts(person.id, clean);
    busy = ""; draw();
    if (out.error) return notify(`Couldn't search: ${out.error}`, "error");
    const n = out.check.results.filter(r => r.result === "found").length;
    notify(n ? `${n} account${n === 1 ? "" : "s"} found under ${clean}.` : `No accounts found under ${clean} on the sites checked.`, n ? "success" : "info");
  };
  wrap.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.id === "oa-name") { ev.preventDefault(); run(ev.target.value); } });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-search")) return run(wrap.querySelector("#oa-name").value);
    if (b.dataset.try) return run(b.dataset.try);
    if (b.dataset.save) { finding(b); saveCaseState(); notify("Saved to Research with the date checked.", "success"); return draw(); }
    if (b.dataset.capture) {
      const f = finding(b);
      b.disabled = true;
      const ex = await captureWebPage(b.dataset.capture);
      if (ex && f) { f.exhibit = ex.id; saveCaseState(); }
      return draw();
    }
    if (b.dataset.watch) return addPageWatch(b.dataset.watch, undefined, `${person.name}: ${b.dataset.name}`);
  });
  draw();
  await openDialog({ title: `Online accounts: ${person.name}`, content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
