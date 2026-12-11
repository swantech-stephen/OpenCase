// Function Module: renderPresentPanes — draws the presentation screen state (issue #220) into an element. Shared by
// the audience window (present.html) and the presenter's preview, so both show exactly the same thing.
//   state: { blank, panes: [{ label, caption, image, text, zoom, highlights: [rect], callout: rect }] }, rects 0–1
window.renderPresentPanes = function renderPresentPanes(root, state) {
  const esc = s => String(s ?? "").replace(/[<&>"]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" }[c]));
  const panes = state && !state.blank && Array.isArray(state.panes) ? state.panes.filter(Boolean) : [];
  root.classList.toggle("is-blank", !panes.length);
  root.classList.toggle("is-split", panes.length > 1);
  root.innerHTML = panes.map((p, i) => `
    <div class="present-pane" data-pane="${i}">
      <div class="present-stage">
        <div class="present-page">
          ${p.image ? `<img alt="${esc(p.label)}" src="${esc(p.image)}">` : `<pre class="present-text">${esc(p.text || "")}</pre>`}
          ${(p.highlights || []).map(r => `<div class="present-mark" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%"></div>`).join("")}
        </div>
        ${p.callout && p.image ? `<div class="present-dim"></div><div class="present-callout" style="background-image:url('${esc(p.image)}')"></div>` : ""}
      </div>
      <div class="present-label">${esc(p.label)}${p.caption ? ` <span>${esc(p.caption)}</span>` : ""}</div>
    </div>`).join("");

  // Fit each page in its pane, then zoom to the chosen region; size the callout to the region's shape
  root.querySelectorAll(".present-pane").forEach((el, i) => {
    const p = panes[i];
    const stage = el.querySelector(".present-stage"), page = el.querySelector(".present-page"), img = page.querySelector("img");
    const layout = () => {
      const SW = stage.clientWidth, SH = stage.clientHeight;
      const nw = img ? img.naturalWidth || 1 : 850, nh = img ? img.naturalHeight || 1 : 1100;
      const fit = Math.min(SW / nw, SH / nh);
      const W = nw * fit, H = nh * fit;
      page.style.width = `${W}px`;
      page.style.height = `${H}px`;
      const z = p.zoom;
      const s = z ? Math.min(SW / (z.w * W), SH / (z.h * H)) : 1;
      const cx = z ? (z.x + z.w / 2) * W : W / 2, cy = z ? (z.y + z.h / 2) * H : H / 2;
      page.style.transform = `translate(${SW / 2 - cx * s}px, ${SH / 2 - cy * s}px) scale(${s})`;
      const box = el.querySelector(".present-callout");
      if (box && p.callout) {
        const r = p.callout;
        const k = Math.min((SW * 0.9) / (r.w * nw), (SH * 0.8) / (r.h * nh));
        const cw = r.w * nw * k, ch = r.h * nh * k;
        Object.assign(box.style, { width: `${cw}px`, height: `${ch}px`, left: `${(SW - cw) / 2}px`, top: `${(SH - ch) / 2}px`,
          backgroundSize: `${nw * k}px ${nh * k}px`, backgroundPosition: `${-r.x * nw * k}px ${-r.y * nh * k}px` });
      }
    };
    if (img && !img.complete) img.addEventListener("load", layout, { once: true });
    layout();
  });
};

/** The page element's 0–1 coordinates under a pointer event (works when zoomed, since the box is the transformed one) */
window.presentPointOnPage = function presentPointOnPage(pageEl, event) {
  const b = pageEl.getBoundingClientRect();
  return { x: (event.clientX - b.left) / b.width, y: (event.clientY - b.top) / b.height };
};
