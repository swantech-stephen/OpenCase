// Function Module: openEmailReminders (issue #180)
// File → Email reminders: a daily email of what's overdue, what's due soon and requests for admission close to being
// deemed admitted. The server sends it from the cloud copy of the case, so the case must be saved to the cloud.
window.openEmailReminders = async function openEmailReminders() {
  let info;
  try {
    const res = await fetch("/api/reminders", { credentials: "same-origin" });
    info = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(info.error || `HTTP ${res.status}`);
  } catch (err) {
    notify(`Couldn't load the reminder settings: ${err.message}`, "error");
    return;
  }
  const p = info.prefs || {};
  const box = document.createElement("div");
  box.className = "email-reminders";
  box.innerHTML = `
    ${info.configured ? "" : `<p class="email-reminders-warn">Email isn't set up on this server yet, so nothing will be sent. The server's administrator sets SMTP_URL (see docs/DEVELOPMENT.md).</p>`}
    <p class="muted">A daily email to ${esc(info.email || "your account's address")}, sent after ${Number(info.hour) || 0}:00 server time, only on days something is due. It reads the cloud copy of the case, so Save to cloud after changes.</p>
    <label class="email-reminders-row"><input type="checkbox" name="enabled" ${p.enabled ? "checked" : ""}> Send me a daily deadline email</label>
    <label class="email-reminders-row">Look ahead
      <select name="days">${[1, 3, 7, 14, 30].map(d => `<option value="${d}" ${Number(p.days) === d ? "selected" : ""}>${d} day${d === 1 ? "" : "s"}</option>`).join("")}</select>
    </label>
    <label class="email-reminders-row"><input type="checkbox" name="overdue" ${p.overdue !== false ? "checked" : ""}> Include overdue responses</label>
    <label class="email-reminders-row"><input type="checkbox" name="admissions" ${p.admissions !== false ? "checked" : ""}> Warn about requests for admission close to being deemed admitted</label>
    ${info.lastSent ? `<p class="muted">Last sent ${esc(info.lastSent)}.</p>` : ""}`;
  const read = () => ({
    enabled: box.querySelector("[name=enabled]").checked,
    days: Number(box.querySelector("[name=days]").value),
    overdue: box.querySelector("[name=overdue]").checked,
    admissions: box.querySelector("[name=admissions]").checked
  });
  const save = async () => {
    const res = await fetch("/api/reminders", {
      method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs: read() })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  };
  const actions = [{ label: "Cancel", value: "cancel" }];
  if (info.configured) actions.push({ label: "Save and send a test", value: "test" });
  actions.push({ label: "Save", value: "save", variant: "primary" });
  const choice = await openDialog({ title: "Email reminders", content: box, actions });
  if (choice !== "save" && choice !== "test") return;
  try {
    await save();
    if (choice === "save") {
      notify(read().enabled ? "Daily deadline emails are on." : "Daily deadline emails are off.", "success");
      return;
    }
    const res = await fetch("/api/reminders/test", { method: "POST", credentials: "same-origin" });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    notify(`Test email sent to ${info.email}.`, "success");
  } catch (err) {
    notify(`Reminders: ${err.message}`, "error");
  }
};
