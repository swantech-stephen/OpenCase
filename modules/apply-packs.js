// Function Module: packs on screen. A pack that is off for this matter (Packs, packs.js) takes its buttons out of
// the menus and the Situations launcher; a heading with nothing left under it goes too. The command palette still
// finds them and offers to turn the pack on (command-palette.js). openPacks is the window with the switches.
window.packFnOf = function packFnOf(btn) {
  return ((btn.getAttribute("onclick") || "").match(/^\s*(\w+)\(/) || [])[1] || "";
};

window.applyPacks = function applyPacks() {
  if (!window.Packs) return;
  const key = Packs.PACKS.map(p => (Packs.isOn(window.caseData, p.id) ? "1" : "0")).join("");
  if (document.body.dataset.packs === key) return;
  document.body.dataset.packs = key;
  document.querySelectorAll("#workspace details.menu .menu-item[onclick], #situationLibrary .slib-item[onclick]").forEach(btn => {
    const off = Packs.offPackOfOpen(window.caseData, packFnOf(btn));
    btn.classList.toggle("pack-off", !!off);
    if (off) btn.dataset.packOff = off; else delete btn.dataset.packOff;
  });
  // A heading whose tools are all off has nothing to head
  document.querySelectorAll("#workspace details.menu .menu-heading").forEach(h => {
    let any = false, showing = false;
    for (let at = h.nextElementSibling; at && !at.classList.contains("menu-heading") && !at.classList.contains("menu-divider"); at = at.nextElementSibling) {
      const items = at.classList.contains("menu-item") ? [at] : [...at.querySelectorAll(".menu-item")];
      items.forEach(i => { any = true; if (!i.classList.contains("pack-off")) showing = true; });
    }
    h.classList.toggle("pack-off", any && !showing);
  });
  const situations = document.getElementById("situationsBtn");
  if (situations) situations.classList.toggle("pack-off", !Packs.isOn(window.caseData, "disputes"));
};

/** Turns a pack on or off for this matter, as its switch does */
window.setPack = function setPack(id, on) {
  const out = Packs.set(caseData, id, on);
  if (out.error) return out;
  saveCaseState();
  applyPacks();
  return out;
};

/** A window in a pack that is off: asks to turn the pack on, then opens it. Resolves true when it opened. */
window.openFromOffPack = async function openFromOffPack(btn) {
  const pack = Packs.find(btn.dataset.packOff);
  if (!pack) { btn.click(); return true; }
  const go = await openDialog({ title: `Turn on ${pack.label}?`, message: `This tool is in the ${pack.label} pack, which is off for this matter. ${pack.detail}`,
    actions: [{ label: "Cancel", value: null }, { label: `Turn on ${pack.label}`, value: "on", variant: "primary" }] });
  if (go !== "on") return false;
  setPack(pack.id, true);
  notify(`${pack.label} is on for this matter. Turn packs on and off under Case → More → Packs.`, "success");
  btn.click();
  return true;
};

window.openPacks = async function openPacks() {
  const wrap = document.createElement("div");
  wrap.className = "packs";
  const draw = () => {
    wrap.innerHTML = `
      <p class="field-hint">Packs are sets of tools that stay out of the way until a matter needs them. Turning one off hides its buttons and keeps the AI from being offered its tools; anything those tools saved stays in the matter. Each matter has its own choice.</p>
      <ul class="packs-list">${Packs.list(caseData).map(p => `
        <li class="packs-item${p.on ? " is-on" : ""}">
          <label class="packs-switch"><input type="checkbox" data-pack="${esc(p.id)}"${p.on ? " checked" : ""}> <strong>${esc(p.label)}</strong></label>
          <p class="packs-detail">${esc(p.detail)}</p>
          <p class="packs-meta">${p.windows} tool${p.windows === 1 ? "" : "s"} in the menus, ${p.tools} for the AI${p.chosen ? "" : p.on ? " · on for this kind of matter, or because it is in use" : " · off until you turn it on"}</p>
        </li>`).join("")}</ul>
      <p class="field-hint">Looking for something that isn't in a menu? Press Ctrl+K and type its name: tools in a pack that is off are listed there, with a button to turn the pack on.</p>`;
  };
  wrap.addEventListener("change", ev => {
    const box = ev.target.closest("[data-pack]");
    if (!box) return;
    setPack(box.dataset.pack, box.checked);
    draw();
    wrap.querySelector(`[data-pack="${box.dataset.pack}"]`)?.focus();
  });
  draw();
  await openDialog({ title: "Packs", content: wrap, actions: [{ label: "Done", value: null, variant: "primary" }] });
};
