// Message imports (issue #212): Evidence → Import messages, or drop an export on the documents. Reads a WhatsApp
// chat export (.txt or .zip with its media), an Android "SMS Backup & Restore" .xml, a Facebook or Instagram
// message .json, or a CSV export (iMazing and similar); you pick the conversations, dates and people; each
// conversation becomes one exhibit, a page per day, every message numbered and citable as #[Exhibit 4, msg 12].

const MSG_IMAGE = /\.(jpe?g|png|gif|webp|heic)$/i;
const msgMediaType = name => ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", mp4: "video/mp4", opus: "audio/ogg", ogg: "audio/ogg", m4a: "audio/mp4", mp3: "audio/mpeg", pdf: "application/pdf", vcf: "text/vcard" })[String(name).split(".").pop().toLowerCase()] || "application/octet-stream";

/** { conversations, media: Map(name -> File) } from an export file, or null when it isn't one */
window.readMessageExport = async function readMessageExport(file) {
  const media = new Map();
  let name = file.name, text = "";
  if (/\.zip$/i.test(file.name)) {
    if (typeof fflate === "undefined") return null;
    let entries;
    try { entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer())); } catch { return null; }
    const chat = Object.keys(entries).find(n => /\.txt$/i.test(n) && MessageImport.detect(n, fflate.strFromU8(entries[n].subarray(0, 4000))) === "whatsapp");
    if (!chat) return null;
    text = fflate.strFromU8(entries[chat]);
    name = /^_chat\.txt$/i.test(chat.split("/").pop()) ? file.name.replace(/\.zip$/i, ".txt") : chat.split("/").pop();
    for (const [n, bytes] of Object.entries(entries)) if (n !== chat && !n.endsWith("/")) media.set(n.split("/").pop(), new File([bytes], n.split("/").pop(), { type: msgMediaType(n) }));
  } else if (/\.(txt|xml|json|csv)$/i.test(file.name)) {
    if (file.size > 200 * 1024 * 1024) return null;
    text = await file.text();
  } else return null;
  if (!MessageImport.detect(name, text)) return null;
  const conversations = MessageImport.parse(name, text);
  return conversations.length ? { conversations, media } : null;
};

window.openMessageImportPicker = function openMessageImportPicker() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".txt,.zip,.xml,.json,.csv";
  input.onchange = async () => { if (input.files[0]) await importMessagesFromFile(input.files[0]); };
  input.click();
};

/** Read an export, ask what to import, then add the exhibits. False when the file isn't a message export. */
window.importMessagesFromFile = async function importMessagesFromFile(file) {
  const read = await readMessageExport(file);
  if (!read) { notify(`${file.name} isn't a message export SuperSuit can read (WhatsApp, SMS Backup & Restore, Facebook, Instagram or CSV).`, "error"); return false; }
  const { conversations, media } = read;
  const box = document.createElement("div");
  box.className = "message-import";
  const range = c => c.messages.length ? `${c.messages[0].at.slice(0, 10)} – ${c.messages[c.messages.length - 1].at.slice(0, 10)}` : "";
  const allPeople = [...new Set(conversations.flatMap(c => c.participants))].sort();
  box.innerHTML = `
    <p class="muted">${esc(file.name)}: ${conversations.length} conversation${conversations.length === 1 ? "" : "s"}. Each one you tick becomes an exhibit with a page per day; every message is numbered so you can cite it as <code>#[Exhibit 4, msg 12]</code>. The export file is kept as the original.</p>
    <fieldset><legend>Conversations</legend>${conversations.map((c, i) => `
      <label><input type="checkbox" data-conv="${i}" ${conversations.length <= 3 ? "checked" : ""}> <strong>${esc(c.title)}</strong> <span class="muted">${c.messages.length} messages · ${esc(range(c))}</span></label>`).join("")}</fieldset>
    <fieldset class="message-import-dates"><legend>Dates (optional)</legend>
      <label>From <input type="date" data-from></label> <label>To <input type="date" data-to></label></fieldset>
    ${allPeople.length > 1 ? `<fieldset class="message-import-people"><legend>Only messages from</legend>${allPeople.map(p => `<label><input type="checkbox" data-person="${esc(p)}" checked> ${esc(p)}</label>`).join("")}</fieldset>` : ""}`;
  const choice = await openDialog({ title: "Import messages", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Import", value: "import", variant: "primary" }] });
  if (choice !== "import") return true;
  const picked = [...box.querySelectorAll("[data-conv]:checked")].map(el => conversations[Number(el.dataset.conv)]);
  if (!picked.length) { notify("No conversations ticked, so nothing was imported.", "info"); return true; }
  const people = box.querySelector(".message-import-people") ? [...box.querySelectorAll("[data-person]:checked")].map(el => el.dataset.person) : null;
  const opts = { from: box.querySelector("[data-from]").value, to: box.querySelector("[data-to]").value, people };
  const original = await storeOriginal(file);
  const added = [];
  for (const conv of picked) {
    const ex = await addMessageExhibit(MessageImport.filter(conv, opts), { file, original, media });
    if (ex) added.push(ex);
  }
  reindexExhibits();
  saveCaseState();
  renderAll();
  notify(added.length ? `Imported ${added.map(e => `${e.id} (${e.messageImport.count} messages)`).join(", ")}.` : "No messages matched the dates and people chosen.", added.length ? "success" : "info");
  return true;
};

const msgDataUrl = file => new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(null); r.readAsDataURL(file); });

/** One conversation as an exhibit: a text page per day, each picture sent right after the day's page */
window.addMessageExhibit = async function addMessageExhibit(conv, { file, original, media = new Map() }) {
  if (!conv.messages.length) return null;
  const ex = CaseDocs.add(caseData, {
    name: file.name,
    userDescription: `${conv.title}: ${conv.messages.length} messages, ${conv.messages[0].at.slice(0, 10)} to ${conv.messages[conv.messages.length - 1].at.slice(0, 10)}, between ${conv.participants.join(", ")}.`,
    description: `Imported messages: ${conv.title}`,
    relevance: "",
    pages: []
  }, "exhibit");
  const stored = new Map();
  for (const p of MessageImport.pages(conv)) {
    ex.pages.push({ sourceFile: file.name, imageBase64: null, rawText: p.text, messageRange: [p.first, p.last], ...(original ? { original: { ...original } } : {}) });
    for (const m of p.media) {
      const f = media.get(m.name);
      if (!f) continue;
      if (!stored.has(m.name)) stored.set(m.name, await storeOriginal(f));
      const kept = stored.get(m.name);
      ex.pages.push({
        sourceFile: m.name, rawText: `${conv.title}: attachment to message #${m.msg} (${m.name})`, messageRange: [m.msg, m.msg],
        imageBase64: MSG_IMAGE.test(m.name) && f.size < 15 * 1024 * 1024 ? await msgDataUrl(f) : null,
        ...(kept ? { original: { ...kept } } : {})
      });
    }
  }
  ex.pages.forEach((pg, i) => { pg.pageLabel = `${ex.id}, Pg ${i + 1}`; });
  ex.messageImport = { kind: conv.kind, title: conv.title, count: conv.messages.length, participants: conv.participants, sha256: original?.sha256 || "" };
  return ex;
};
