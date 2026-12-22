// Function Module: the channel board and the Stand board phone app (#1314). What the phone sends (a post, a price,
// sold out) changes only the channel board, so it is taken as it arrives, with no Accept step: applyStandItem does
// one, takeStandItems does every one waiting, and pushStandConfig sends the price list to the phones.

/** The board as the Stand board app keeps it on the phone */
window.standConfig = function standConfig() {
  const b = ChannelBoard.read(caseData);
  return CompanionApps.cleanConfig("stand", { name: b.name, prices: b.prices.map(p => ({ item: p.item, price: ChannelBoard.priceText({ ...p, soldOut: false }), unit: p.unit, soldOut: p.soldOut })) });
};

/** Sends the price list to every phone with Stand board (quietly: the board is saved either way) */
window.pushStandConfig = function pushStandConfig() {
  if (window.IS_DEMO || !window.caseData || !caseData.companionOn) return;
  const cfg = JSON.stringify(standConfig());
  if (cfg === window.standConfigSent) return;
  window.standConfigSent = cfg;
  fetch("/api/companion/config/stand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: cfg }).catch(() => { window.standConfigSent = ""; });
};

/** Puts one thing the Stand board app sent on the channel board: { done: "what changed" } or { error } */
window.applyStandItem = async function applyStandItem(item, fileRows = []) {
  const m = item.meta || {};
  if (item.kind === "boardprice") {
    if (m.price != null && m.price !== "") {
      const r = ChannelBoard.as("phone", () => ChannelBoard.addPrice(caseData, { item: m.item, price: m.price, unit: m.unit }));
      return r.error ? { error: r.error } : { done: `${r.price.item}: ${ChannelBoard.priceText(r.price)}` };
    }
    const r = ChannelBoard.as("phone", () => ChannelBoard.editPrice(caseData, String(m.item || ""), { soldOut: m.soldOut === "1" || m.soldOut === 1 }));
    return r.error ? { error: r.error } : { done: `${r.price.item}: ${r.price.soldOut ? "sold out" : "back in"}` };
  }
  if (item.kind === "boardpost") {
    let image = "";
    if (fileRows[0]) {
      try { image = await channelBoardPicture(await (await fetch(`/api/companion/inbox/files/${fileRows[0].id}`)).blob()); } catch { image = ""; }
    }
    const kind = ["fresh", "special", "announcement"].includes(m.postKind) ? m.postKind : "announcement";
    const r = ChannelBoard.as("phone", () => ChannelBoard.addPost(caseData, { kind, title: item.title, text: item.text, until: m.until, ...(image ? { image } : {}) }));
    return r.error ? { error: r.error } : { done: `Posted "${r.post.title || r.post.text}"` };
  }
  return { error: "Stand board can't send that." };
};

/** Takes everything the Stand board app has waiting, oldest first: { taken, done: [...] } */
window.takeStandItems = async function takeStandItems(box) {
  const out = { taken: 0, done: [] };
  if (window.IS_DEMO || window.standTaking || !box || !Array.isArray(box.items)) return out;
  const mine = box.items.filter(i => i && i.app === "stand").sort((a, b) => a.id - b.id);
  if (!mine.length) return out;
  window.standTaking = true;
  try {
    const ids = [];
    for (const item of mine) {
      const r = await applyStandItem(item, (item.files || []).map(fid => (box.files || []).find(f => f.id === fid)).filter(Boolean));
      ids.push(item.id);   // one that can't be applied (an item no longer on the list) is let go too
      if (r.done) { out.taken++; out.done.push(r.done); }
    }
    saveCaseState();
    await dismissCompanionItems(ids);
    pushStandConfig();
    if (window.caseChannelBus && window.caseChannelGenre) caseChannelSend();
    if (out.taken) notify(`From the stand: ${out.done.slice(0, 3).join("; ")}${out.done.length > 3 ? `, and ${out.done.length - 3} more` : ""}.`, "success");
  } finally { window.standTaking = false; }
  return out;
};
