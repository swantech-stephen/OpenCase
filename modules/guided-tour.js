// Function Module: startGuidedTour
// A short tour of the screen: each stop outlines one part of the page and explains it in a bubble next to it,
// with Back, Next and Done. Stops come from GuidedStart.TOUR; one whose part isn't on screen is skipped.
// Esc ends the tour.
window.startGuidedTour = function startGuidedTour(stops = GuidedStart.TOUR) {
  endGuidedTour();
  const visible = el => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const list = stops.map(s => ({ ...s, el: document.querySelector(s.selector) })).filter(s => visible(s.el));
  if (!list.length) return;
  let i = 0;
  const bubble = document.createElement("div");
  bubble.className = "guided-tour-bubble";
  bubble.setAttribute("role", "dialog");
  bubble.setAttribute("aria-live", "polite");
  bubble.setAttribute("aria-label", "Tour");
  document.body.appendChild(bubble);
  const onKey = e => { if (e.key === "Escape") endGuidedTour(); };
  document.addEventListener("keydown", onKey);
  window.guidedTourState = { bubble, onKey };

  const show = () => {
    document.querySelectorAll(".guided-tour-target").forEach(el => el.classList.remove("guided-tour-target"));
    const s = list[i];
    s.el.classList.add("guided-tour-target");
    s.el.scrollIntoView({ block: "nearest", inline: "nearest" });
    bubble.innerHTML = `
      <div class="guided-tour-count">${i + 1} of ${list.length}</div>
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.text)}</p>
      <div class="guided-nav">
        ${i > 0 ? `<button type="button" class="btn" data-tour-back>Back</button>` : ""}
        <span class="guided-spacer"></span>
        <button type="button" class="btn" data-tour-end>${i === list.length - 1 ? "Close" : "Skip"}</button>
        ${i < list.length - 1 ? `<button type="button" class="btn btn-primary" data-tour-next>Next</button>` : ""}
      </div>`;
    // Beside the outlined part: below it if there's room, otherwise above, kept on screen
    const r = s.el.getBoundingClientRect();
    const bw = Math.min(340, window.innerWidth - 24);
    bubble.style.width = `${bw}px`;
    const bh = bubble.offsetHeight;
    let top, left;
    if (r.height > window.innerHeight * 0.5) {
      // A tall part (a side panel): beside it, near its top
      top = Math.max(12, Math.min(r.top + 40, window.innerHeight - bh - 12));
      left = r.right + 12 + bw <= window.innerWidth - 12 ? r.right + 12 : Math.max(12, r.left - bw - 12);
    } else {
      top = r.bottom + 12;
      if (top + bh > window.innerHeight - 12) top = Math.max(12, r.top - bh - 12);
      if (top + bh > window.innerHeight - 12) top = Math.max(12, window.innerHeight - bh - 12);
      left = Math.min(Math.max(12, r.left), window.innerWidth - bw - 12);
    }
    bubble.style.top = `${top}px`;
    bubble.style.left = `${left}px`;
    const go = (sel, fn) => { const b = bubble.querySelector(sel); if (b) b.addEventListener("click", fn); };
    go("[data-tour-next]", () => { i++; show(); });
    go("[data-tour-back]", () => { i--; show(); });
    go("[data-tour-end]", () => endGuidedTour());
    (bubble.querySelector("[data-tour-next]") || bubble.querySelector("[data-tour-end]")).focus();
  };
  show();
};

window.endGuidedTour = function endGuidedTour() {
  const st = window.guidedTourState;
  document.querySelectorAll(".guided-tour-target").forEach(el => el.classList.remove("guided-tour-target"));
  if (!st) return;
  st.bubble.remove();
  document.removeEventListener("keydown", st.onKey);
  window.guidedTourState = null;
};
