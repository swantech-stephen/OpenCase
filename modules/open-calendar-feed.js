// Function Module: the live calendar link (issue #1152). A phone's calendar subscribes once and the case's
// deadlines and court dates stay current there. The server side is calendar-feed.js (/api/calendar/feed, /cal/:token.ics).

const cfEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The link's state from the server: { on, url, webcal, lastUsed, reachable, public, ... } or { error } */
window.calendarFeed = async function calendarFeed(method = "GET") {
  if (window.IS_DEMO) return { error: "Sign in to make a calendar link." };
  try {
    const res = await fetch("/api/calendar/feed", { method });
    const body = await res.json().catch(() => ({}));
    return res.ok ? body : { error: body.error || "Couldn't reach the calendar link." };
  } catch { return { error: "Couldn't reach SuperSuit." }; }
};

/** The inside of the window for a link's state */
window.calendarFeedHtml = function calendarFeedHtml(link, svg = "") {
  if (link.error) return `<p class="field-hint">${cfEsc(link.error)}</p>`;
  if (!link.on) {
    return `<p>Subscribe to this case in your phone's calendar once. New deadlines and court dates show up there by themselves, with reminders; you don't export again.</p>
      <button type="button" class="btn btn-primary" data-cf="make">Make a calendar link</button>`;
  }
  const seen = link.lastUsed ? new Date(link.lastUsed).toLocaleString() : "";
  return `<ol class="cf-steps">
      <li><strong>iPhone or iPad:</strong> scan the code with the camera and tap Subscribe. Or open the link in Safari.</li>
      <li><strong>Android:</strong> ${link.public ? "in Google Calendar on a computer, Other calendars → From URL, and paste the link." : "a calendar sync app (ICSx⁵ is free) subscribes to the link and puts it in your calendar."}</li>
      <li><strong>Computer:</strong> Outlook, Apple Calendar and Thunderbird can subscribe to the link too.</li>
    </ol>
    ${svg ? `<div class="phone-qr-code" aria-label="QR code for the calendar link">${svg}</div>` : ""}
    <div class="phone-qr-url cf-url">${cfEsc(link.webcal)}</div>
    <div class="cf-actions"><button type="button" class="btn" data-cf="copy">Copy the link</button></div>
    ${link.public ? "" : `<p class="field-hint">Your calendar refreshes only while it can reach this computer (the same Wi-Fi), so check it now and then when you're away.${link.reachable ? "" : " Right now your phone can't reach this address: open Phone upload on the toolbar and press Let my phone connect."}</p>`}
    ${seen ? `<p class="field-hint cf-seen">Last checked by a calendar: ${cfEsc(seen)}</p>` : `<p class="field-hint cf-seen">No calendar has checked it yet.</p>`}
    <p class="field-hint">Anyone with this link can see the case's dates and their titles, so keep it to yourself. A new link ends the old one.</p>
    <div class="cf-actions"><button type="button" class="btn" data-cf="make">Make a new link</button><button type="button" class="btn btn-danger" data-cf="off">Turn the link off</button></div>`;
};

window.openCalendarFeed = async function openCalendarFeed() {
  if (window.IS_DEMO) { notify("Sign in to make a calendar link.", "info"); return; }
  const box = document.createElement("div");
  box.className = "phone-qr calendar-feed";
  const draw = async link => {
    let svg = "";
    if (link.on) { try { await loadQrLibrary(); const qr = qrcode(0, "M"); qr.addData(link.webcal); qr.make(); svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* the address still shows */ } }
    box.innerHTML = calendarFeedHtml(link, svg);
    box.querySelectorAll("[data-cf]").forEach(b => b.onclick = async () => {
      const act = b.dataset.cf;
      if (act === "copy") { try { await navigator.clipboard.writeText(link.webcal); notify("Calendar link copied.", "success"); } catch { notify("Select the link and copy it.", "info"); } return; }
      if (act === "off" && !(await confirmDialog({ title: "Turn the link off", message: "Turn the calendar link off? Calendars subscribed to it stop updating.", confirmLabel: "Turn off", danger: true }))) return;
      b.disabled = true;
      const next = await calendarFeed(act === "off" ? "DELETE" : "POST");
      if (next.error) { notify(next.error, "error"); b.disabled = false; return; }
      draw(next);
    });
  };
  draw(await calendarFeed());
  await openDialog({ title: "Calendar on my phone", content: box, actions: [{ label: "Close", value: "close" }] });
};
