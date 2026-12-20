// Case card, a companion app (issue #1168), served at /companion/companion-card.js for companion.html. Read-only: the
// case title and number, court and judge, each side and its lawyer (tap to call or email), the next dates with where,
// and who's who. It comes from SuperSuit as this app's settings and is kept on the phone for no signal; nothing here
// can change the case. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let card = read("card", {});
  // This app sends nothing, so the parts of the page about sending don't apply
  document.querySelectorAll("#cpSent, .cp-where").forEach(el => { (el.closest("p") || el).hidden = true; });
  const sentHead = document.getElementById("cpSent")?.previousElementSibling;
  if (sentHead && sentHead.tagName === "H2") sentHead.hidden = true;
  document.querySelectorAll(".cp-owner-only").forEach(el => { if (/waits in SuperSuit/.test(el.textContent)) el.hidden = true; });

  const tel = p => `tel:${String(p).replace(/[^\d+x]/gi, "").replace(/x/i, ",")}`;
  const contact = x => [
    x.phone ? `<a class="cc-act" href="${esc(tel(x.phone))}">📞 ${esc(x.phone)}</a>` : "",
    x.email ? `<a class="cc-act" href="mailto:${esc(x.email)}">✉ ${esc(x.email)}</a>` : ""
  ].join("");
  const day = iso => { const d = new Date(`${iso}T12:00:00Z`); return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }); };
  const map = place => (place && !/^https?:/i.test(place) ? ` <a class="cc-map" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}">Map</a>` : "");

  function draw() {
    if (!card.caseTitle && !(card.sides || []).length) {
      box.innerHTML = `<p class="ct-empty">No case card on this phone yet. In SuperSuit on your computer, open Phone apps and choose <strong>Update the case card on my phones</strong>, then open this app once with signal.</p>`;
      return;
    }
    box.innerHTML = `
      <section class="cc-head">
        <h2>${esc(card.caseTitle)}</h2>
        ${card.caseNumber ? `<p class="cc-big">Case No. <strong>${esc(card.caseNumber)}</strong></p>` : ""}
        ${card.court ? `<p>${esc(card.court)}</p>` : ""}
        ${card.judge ? `<p>Judge: <strong>${esc(card.judge)}</strong></p>` : ""}
      </section>
      ${(card.sides || []).map(s => `<section class="cc-side">
        <h3>${esc(s.role)}${s.mine ? " (you)" : ""}</h3>
        <p><strong>${esc(s.name)}</strong></p>${s.mine ? contact(s) : ""}
        ${s.lawyer ? `<p class="cc-lawyer">Lawyer: <strong>${esc(s.lawyer.name)}</strong>${s.lawyer.firm ? `, ${esc(s.lawyer.firm)}` : ""}</p>${contact(s.lawyer)}${s.lawyer.address ? `<p class="cc-small">${esc(s.lawyer.address)}</p>` : ""}`
          : s.mine ? "" : `<p class="cc-small">No lawyer listed: representing themselves.</p>`}
      </section>`).join("")}
      <section class="cc-dates"><h3>Next dates</h3>
        ${(card.dates || []).length ? `<ul>${card.dates.map(d => `<li><strong>${esc(day(d.date))}${d.time ? ` ${esc(d.time)}` : ""}</strong><br>${esc(d.title)}${d.place ? `<br><span class="cc-small">${esc(d.place)}</span>${map(d.place)}` : ""}</li>`).join("")}</ul>` : `<p class="cc-small">None on the calendar.</p>`}
      </section>
      ${(card.people || []).length ? `<section class="cc-people"><h3>Who's who</h3><ul>${card.people.map(p => `<li><strong>${esc(p.name)}</strong> <span class="cc-small">${esc([p.role, p.organization].filter(Boolean).join(", "))}</span>${p.phone || p.email ? `<br>${contact(p)}` : ""}</li>`).join("")}</ul></section>` : ""}
      <p class="phone-upload-note cc-updated">${card.sentAt ? `Updated ${esc(new Date(card.sentAt).toLocaleString())}. ` : ""}Kept on this phone for no signal. To change it, change the case in SuperSuit and send the card again.</p>`;
  }

  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || (!out.config.caseTitle && !(out.config.sides || []).length)) return;
    const changed = JSON.stringify(out.config) !== JSON.stringify(card);
    card = out.config;
    write("card", card);
    if (changed) draw();
  }).catch(() => {});
  draw();
})();
