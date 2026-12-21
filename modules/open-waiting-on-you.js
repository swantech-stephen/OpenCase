// Function Module: Waiting on you (#1242). One list of everything that needs the person, from deadlines to what the
// phone sent, each with a button to the place that handles it. Logic in waiting-on-you.js.
// The phone inbox as last fetched (the server keeps it, not the case)
const wyInbox = () => window.companionInboxLast || null;

/** The toolbar count (deadlines and the case; the phone inbox when it's been fetched) */
window.renderWaitingBadge = function renderWaitingBadge() {
  const btn = document.getElementById("waitingBtn");
  if (!btn || !window.WaitingOnYou || !window.caseData) return;
  const s = WaitingOnYou.summary(caseData, { inbox: wyInbox() });
  const badge = btn.querySelector(".wy-count");
  if (badge) { badge.textContent = String(s.total); badge.hidden = !s.total; badge.classList.toggle("wy-urgent", s.urgent > 0); }
  btn.title = s.total ? `${s.total} thing${s.total === 1 ? "" : "s"} waiting on you${s.urgent ? `, ${s.urgent} soon or passed` : ""}` : "Nothing is waiting on you";
};

window.renderWaitingOnYou = function renderWaitingOnYou(wrap) {
  const e = esc, s = WaitingOnYou.summary(caseData, { inbox: wyInbox() });
  wrap.innerHTML = s.total
    ? `<p class="field-hint">Everything that needs you, from every part of the case. The most pressing first.</p>
      ${s.groups.map(g => `<section class="wy-group" data-wy-group="${e(g.id)}"><h4>${e(g.label)} <span class="wy-n">${g.lines.length}</span></h4>
        <ul class="wy-list">${g.lines.map(l => `<li class="wy-line${l.urgent ? " wy-urgent" : ""}">
          <div class="wy-text"><span class="wy-title">${e(l.title)}</span>${l.detail ? `<span class="wy-detail">${e(l.detail)}</span>` : ""}</div>
          ${l.open ? `<button type="button" class="btn btn-sm" data-wy-open="${e(l.open)}">Open</button>` : ""}</li>`).join("")}</ul></section>`).join("")}`
    : `<p class="wy-clear">Nothing is waiting on you right now.</p>`;
};

window.openWaitingOnYou = async function openWaitingOnYou() {
  const wrap = document.createElement("div");
  wrap.className = "waiting-on-you";
  renderWaitingOnYou(wrap);
  if (!window.IS_DEMO && typeof fetchCompanionInbox === "function") {
    fetchCompanionInbox().then(() => { if (wrap.isConnected) renderWaitingOnYou(wrap); }).catch(() => {});
  }
  let next = null;
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-wy-open]"); if (!b) return;
    next = b.dataset.wyOpen;
    wrap.closest("dialog")?.close("close");
  });
  await openDialog({ title: "Waiting on you", content: wrap, actions: [{ label: "Close", value: "close" }] });
  if (next && typeof window[next] === "function") window[next]();
  renderWaitingBadge();
};
