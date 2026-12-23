// Function Module: Take a note from an area of a page. In the page viewer's annotate mode, drag a square: the text
// inside it is read (with the same OCR the scans use, so it works on a photo as well as a typed page), shown beside
// the piece of the page for checking, and saved as a Testify note that names the document and page and is attached
// to the document. The page itself isn't changed unless "Leave a box on the page" is ticked (not offered on a locked exhibit).

/** The piece of a page picture inside rect ({x, y, w, h} as shares of the page), as a PNG data URL; scale > 1 enlarges it for reading */
window.cropPageArea = function cropPageArea(imageBase64, rect, { scale = 1, maxSide = 2400 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const sx = Math.max(0, Math.round(rect.x * img.naturalWidth)), sy = Math.max(0, Math.round(rect.y * img.naturalHeight));
      const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(rect.w * img.naturalWidth)));
      const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(rect.h * img.naturalHeight)));
      const k = Math.min(scale, maxSide / Math.max(sw, sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sw * k));
      canvas.height = Math.max(1, Math.round(sh * k));
      const g = canvas.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("The page's picture couldn't be read."));
    img.src = imageBase64;
  });
};

/** What the note says: the words from the page in quotation marks, then where they came from */
window.clipNoteText = function clipNoteText(words, cite) {
  const quote = String(words || "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return `${quote ? `\u201c${quote}\u201d\n\n` : ""}From ${cite}.`;
};

window.clipPageToNote = async function clipPageToNote({ item, title, page, pageIndex, rect, addBox = null }) {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cite = `${title}, Pg ${pageIndex + 1}`;
  let crop = "";
  try { crop = await cropPageArea(page.imageBase64, rect); } catch (err) { notify(err.message, "error"); return; }

  const wrap = document.createElement("div");
  wrap.className = "clip-note";
  wrap.innerHTML = `
    <p class="field-hint">From <strong>${esc(cite)}</strong>. Check the words against the page, fix anything that was read wrong, then save.</p>
    <img class="clip-note-img" src="${crop}" alt="The area of the page you marked">
    <label class="clip-note-label">What it says
      <textarea class="clip-note-text" rows="6" placeholder="Reading the text\u2026" disabled></textarea>
    </label>
    <p class="field-hint clip-note-status" role="status">Reading the text in the area\u2026</p>
    <label class="clip-note-label">Your note about it (optional)
      <textarea class="clip-note-mine" rows="2" placeholder="Why this matters"></textarea>
    </label>
    ${!addBox ? "" : `<label class="clip-note-check"><input type="checkbox" class="clip-note-box" checked> Leave a box on the page</label>`}`;
  const area = wrap.querySelector(".clip-note-text"), status = wrap.querySelector(".clip-note-status");
  let open = true;

  // Read the words: the area enlarged, which OCR reads better than small print
  (async () => {
    let words = "", failed = "";
    try { words = await ocrImageText(await cropPageArea(page.imageBase64, rect, { scale: 2 })); }
    catch (err) { failed = "The text couldn't be read here, so type what it says."; }
    if (!open) return;
    area.disabled = false;
    area.placeholder = "Type what it says";
    if (!area.value) area.value = words;
    status.textContent = failed || (words ? "Read from the page. Compare it with the picture above." : "No words were found in the area. Type what it says, or save the note without them.");
  })();

  const choice = await openDialog({ title: "Take a note from the page", content: wrap, actions: [{ label: "Cancel", value: "cancel" }, { label: "Save to Testify", value: "save", variant: "primary" }] });
  open = false;
  if (choice !== "save") return;
  const mine = wrap.querySelector(".clip-note-mine").value.trim();
  const text = `${mine ? `${mine}\n\n` : ""}${clipNoteText(area.value, cite)}`;
  const out = await addTestifyNote({ text, files: item ? [journalExhibitUid(item)] : [] }, { ref: cite });
  if (out.error) { notify(out.error, "error"); return; }
  if (addBox && wrap.querySelector(".clip-note-box")?.checked) addBox();
  notify(`Saved as Testify note ${out.note.id}, from ${cite}.`, "success");
};
