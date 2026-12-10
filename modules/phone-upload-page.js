// The phone's side of "Add photos from phone" (issue #204), loaded by phone-upload.html without an account: the
// link's token (in the address) is the only key. Each picked file is sent on its own and listed as it arrives.
(function () {
  const token = location.pathname.split("/").pop();
  const list = document.getElementById("phoneSent");
  const row = (name, text, state) => {
    const li = document.createElement("li");
    li.className = state || "";
    li.innerHTML = "<span class=\"phone-upload-name\"></span><span class=\"phone-upload-state\"></span>";
    li.firstChild.textContent = name;
    li.lastChild.textContent = text;
    list.prepend(li);
    return li;
  };
  async function send(file) {
    const li = row(file.name || "Photo", "Sending…", "is-sending");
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
    } catch (err) {
      li.className = "is-failed";
      li.lastChild.textContent = err.message;
    }
  }
  ["phoneCamera", "phonePick"].forEach(id => document.getElementById(id).addEventListener("change", async ev => {
    const files = [...ev.target.files];
    ev.target.value = "";
    for (const f of files) await send(f);
  }));
})();
