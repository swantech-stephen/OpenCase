// The phone's side of "Add photos from phone" (issue #204), loaded by phone-upload.html without an account: the
// link's token (in the address) is the only key. Each picked file is sent on its own and listed as it arrives.
(function () {
  const token = location.pathname.split("/").pop();
  const list = document.getElementById("phoneSent");
  const row = (name, text, state, into = list) => {
    const li = document.createElement("li");
    li.className = state || "";
    li.innerHTML = "<span class=\"phone-upload-name\"></span><span class=\"phone-upload-state\"></span>";
    li.firstChild.textContent = name;
    li.lastChild.textContent = text;
    into.prepend(li);
    return li;
  };
  async function send(file, into = list) {
    const li = row(file.name || "Photo", "Sending…", "is-sending", into);
    try {
      const res = await fetch(`/api/phone-upload/${token}/send`, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name || "") },
        body: file
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || (res.status === 413 ? "The file is too large (25 MB at most)." : `Error ${res.status}`));
      li.className = "is-sent";
      li.lastChild.textContent = "Sent ✓";
      return out.index;
    } catch (err) {
      li.className = "is-failed";
      li.lastChild.textContent = err.message;
      return null;
    }
  }
  ["phoneCamera", "phonePick"].forEach(id => document.getElementById(id).addEventListener("change", async ev => {
    const files = [...ev.target.files];
    ev.target.value = "";
    for (const f of files) await send(f);
  }));

  // A journal entry (issue #313): its attachments are sent as they're picked, then the entry names them
  const form = document.getElementById("phoneJournalForm");
  const attachedList = document.getElementById("phoneJournalAttached");
  let attached = [];
  const pad = n => String(n).padStart(2, "0");
  const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  form.elements.at.value = nowLocal();
  document.getElementById("phoneJournalFiles").addEventListener("change", async ev => {
    const files = [...ev.target.files];
    ev.target.value = "";
    for (const f of files) { const i = await send(f, attachedList); if (i != null) attached.push(i); }
  });
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    try {
      const res = await fetch(`/api/phone-upload/${token}/journal`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, files: attached }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
      row(`Journal: ${data.text.slice(0, 40)}${data.text.length > 40 ? "…" : ""}`, "Saved ✓", "is-sent");
      form.reset();
      form.elements.at.value = nowLocal();
      attached = [];
      attachedList.innerHTML = "";
      document.getElementById("phoneJournal").open = false;
    } catch (err) {
      row("Journal entry", err.message, "is-failed");
    } finally {
      btn.disabled = false;
    }
  });
})();
