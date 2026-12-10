// Function Module: working together on a case (issue #131) — loadCaseAccess, openCaseAccess, openSharedCases,
// openCaseFor and the banner. The owner invites other accounts as editor, contributor or viewer (File → People
// with access); they open it from File → Cases shared with me. Each case has its own copy in the browser, saves
// still go through Save to cloud (a save over someone else's newer save asks first, #130), and the server keeps
// contributors from deleting and records who saved what. Roles are in case-members.js (CaseMembers).
let caseAccessPresenceTimer = null;
let caseAccessOthers = [];

const caseRoleLabel = role => (role === "owner" ? "Owner" : CaseMembers.ROLES[role]?.label || role);

/** Reads who has access to the open case, shows the banner, and starts checking who else is here */
window.loadCaseAccess = async function loadCaseAccess() {
  if (IS_DEMO) return;
  try {
    const res = await fetch("/api/case/members");
    const out = await res.json().catch(() => ({}));
    if (res.status === 403 && out.noAccess) {
      caseAccess = { ownerId: caseOwnerId, role: null, noAccess: true, members: [] };
    } else if (res.ok) {
      caseAccess = { ownerId: out.ownerId, ownerEmail: out.ownerEmail, role: out.role, you: out.you, youEmail: out.youEmail, members: out.members, activity: out.activity, caseName: out.caseName || "", caseCount: out.caseCount || 1 };
    } else return;
  } catch { return; }
  renderCaseAccessBanner();
  clearInterval(caseAccessPresenceTimer);
  if (caseAccess.role && (caseAccess.role !== "owner" || caseAccess.members.length)) {
    caseAccessCheckIn();
    caseAccessPresenceTimer = setInterval(caseAccessCheckIn, 30000);
  }
};

window.caseAccessCheckIn = async function caseAccessCheckIn() {
  try {
    const res = await fetch("/api/case/presence", { method: "POST" });
    if (!res.ok) return;
    const out = await res.json();
    caseAccessOthers = out.others || [];
    renderCaseAccessBanner();
    await caseSyncCheck(out);
  } catch {}
};

window.renderCaseAccessBanner = function renderCaseAccessBanner() {
  const el = document.getElementById("caseAccessBanner");
  if (!el || !caseAccess) return;
  const here = (caseAccessOthers.length ? `<span class="case-access-here">Also here now: ${caseAccessOthers.map(esc).join(", ")}</span>` : "") + caseSyncBannerHtml();
  let html = "";
  if (caseAccess.noAccess) {
    html = `<span>You no longer have access to this shared case.</span> <button type="button" class="btn btn-small" onclick="openCaseFor(null)">Back to my case</button>`;
  } else if (caseAccess.role !== "owner") {
    html = `<span>You're working in <strong>${esc(caseAccess.ownerEmail)}</strong>'s case${caseAccess.caseName ? ` <strong>${esc(caseAccess.caseName)}</strong>` : ""} as <strong>${esc(caseRoleLabel(caseAccess.role))}</strong>${caseAccess.role === "viewer" ? " (changes can't be saved)" : caseAccess.role === "contributor" ? " (you can add and edit, not delete)" : ""}.</span>
      ${here}
      <button type="button" class="btn btn-small" onclick="openCaseAccess()">People with access</button>
      <button type="button" class="btn btn-small" onclick="openCaseFor(null)">Back to my case</button>`;
  } else if (caseAccess.caseCount > 1 || here) {
    // With more than one case (#200), the banner says which one is open
    html = `${caseAccess.caseCount > 1 ? `<span>Case: <strong>${esc(caseAccess.caseName)}</strong></span>` : ""}
      ${here}
      ${here ? `<button type="button" class="btn btn-small" onclick="openCaseAccess()">People with access</button>` : ""}
      ${caseAccess.caseCount > 1 ? `<button type="button" class="btn btn-small" onclick="openMyCases()">My cases</button>` : ""}`;
  }
  el.innerHTML = html;
  el.hidden = !html;
  const save = document.getElementById("cloudSaveBtn");
  if (save) {
    save.disabled = caseAccess.role === "viewer";
    save.title = caseAccess.role === "viewer" ? "Viewers can't save changes" : "";
  }
};

/** Switches this browser to a case: someone else's that was shared with you, or your own (null) */
window.openCaseFor = async function openCaseFor(ownerId) {
  try {
    const res = await fetch("/api/case/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner: ownerId || 0 }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  } catch (err) {
    notify(`Couldn't open that case: ${err.message}`, "error");
    return;
  }
  // Each case has its own copy in this browser, so the page reloads into the other one
  clearTimeout(saveCaseTimer);
  try { await writeCaseToBrowser(); } catch {}
  location.reload();
};

/** File → Cases shared with me */
window.openSharedCases = async function openSharedCases() {
  let list = [];
  try {
    const res = await fetch("/api/case/shared-with-me");
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    list = (await res.json()).cases;
  } catch (err) {
    notify(`Couldn't list shared cases: ${err.message}`, "error");
    return;
  }
  const current = caseOwnerId || null;
  const box = document.createElement("div");
  box.className = "case-access";
  box.innerHTML = `
    <ul class="case-access-list">
      <li><span><strong>Your own cases</strong> <span class="muted">· File → My cases</span></span><button type="button" class="btn btn-small" data-mine="1">My cases</button></li>
      ${list.map(c => `<li><span><strong>${esc(c.ownerEmail)}</strong>'s case${c.name ? ` <strong>${esc(c.name)}</strong>` : ""} <span class="muted">· ${esc(caseRoleLabel(c.role))}${c.updatedAt ? ` · saved ${esc(new Date(CloudVersions.timeOf(c.updatedAt)).toLocaleString())}` : " · nothing saved yet"}</span></span>
        ${Number(c.ownerId) === Number(current) ? `<span class="muted">Open now</span>` : `<button type="button" class="btn btn-small" data-open="${Number(c.ownerId)}">Open</button>`}</li>`).join("")}
    </ul>
    ${list.length ? "" : `<p class="muted">No one has shared a case with you yet. They can invite you from File → People with access.</p>`}`;
  box.addEventListener("click", ev => {
    if (ev.target.closest("[data-mine]")) { box.closest("dialog")?.close("mine"); openMyCases(); return; }
    const b = ev.target.closest("[data-open]");
    if (!b) return;
    box.closest("dialog")?.close("open");
    openCaseFor(b.dataset.open ? Number(b.dataset.open) : null);
  });
  await openDialog({ title: "Cases shared with me", content: box, actions: [{ label: "Close", value: "close" }] });
};

/** File → People with access: invite accounts to your case and set their roles; recent changes by everyone */
window.openCaseAccess = async function openCaseAccess() {
  await loadCaseAccess();
  if (!caseAccess || caseAccess.noAccess) { notify("Couldn't read who has access to this case.", "error"); return; }
  const box = document.createElement("div");
  box.className = "case-access";
  const isOwner = caseAccess.role === "owner";
  const roleOptions = (sel, short) => Object.entries(CaseMembers.ROLES).map(([id, r]) => `<option value="${id}" ${id === sel ? "selected" : ""} title="${esc(r.desc)}">${esc(r.label)}${short ? "" : `: ${esc(r.desc)}`}</option>`).join("");
  const render = () => {
    const a = caseAccess;
    box.innerHTML = `
      ${isOwner ? `<fieldset class="case-access-invite"><legend>Invite someone</legend>
        <p class="muted">They need an approved account on this server. They'll find the case under File → Cases shared with me.</p>
        <div class="case-access-fields">
          <input type="email" class="field-input" name="email" placeholder="name@example.com" aria-label="Email address">
          <select class="field-input" name="role" aria-label="Role">${roleOptions("contributor")}</select>
          <button type="button" class="btn btn-primary" data-act="invite">Invite</button>
        </div></fieldset>` : ""}
      <h3>People with access</h3>
      <ul class="case-access-list">
        <li><span><strong>${esc(a.ownerEmail)}</strong> <span class="muted">· Owner</span></span></li>
        ${a.members.map(m => `<li><span><strong>${esc(m.email)}</strong>${isOwner ? "" : ` <span class="muted">· ${esc(caseRoleLabel(m.role))}</span>`}</span>
          ${isOwner ? `<span class="case-access-controls"><select class="field-input" data-role="${m.id}" aria-label="Role for ${esc(m.email)}">${roleOptions(m.role, true)}</select>
            <button type="button" class="btn btn-small" data-remove="${m.id}" aria-label="Remove ${esc(m.email)}">Remove</button></span>` : ""}</li>`).join("")}
      </ul>
      ${a.members.length ? "" : `<p class="muted">Only you so far.</p>`}
      <h3>Recent changes</h3>
      ${a.activity && a.activity.length ? `<ul class="case-access-activity">${a.activity.map(x => `<li><strong>${esc(x.email)}</strong> ${esc(x.summary)} <span class="muted">${esc(new Date(CloudVersions.timeOf(x.at)).toLocaleString())}</span></li>`).join("")}</ul>` : `<p class="muted">Each Save to cloud is listed here with who saved and what changed.</p>`}`;
  };
  const invite = async (email, role) => {
    const res = await fetch("/api/case/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, role }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    return out.member;
  };
  box.addEventListener("click", async ev => {
    try {
      if (ev.target.closest("[data-act=invite]")) {
        const email = box.querySelector("[name=email]").value.trim();
        if (!email) { notify("Type their email address.", "info"); return; }
        const m = await invite(email, box.querySelector("[name=role]").value);
        notify(`${m.email} can now open this case as ${caseRoleLabel(m.role).toLowerCase()}.`, "success");
        await loadCaseAccess(); render();
      } else if (ev.target.closest("[data-remove]")) {
        const id = ev.target.closest("[data-remove]").dataset.remove;
        const res = await fetch(`/api/case/members/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
        await loadCaseAccess(); render();
      }
    } catch (err) {
      notify(err.message, "error");
    }
  });
  box.addEventListener("change", async ev => {
    const sel = ev.target.closest("[data-role]");
    if (!sel) return;
    const m = caseAccess.members.find(x => String(x.id) === sel.dataset.role);
    try { await invite(m.email, sel.value); notify(`${m.email} is now ${caseRoleLabel(sel.value).toLowerCase()}.`, "success"); await loadCaseAccess(); render(); }
    catch (err) { notify(err.message, "error"); }
  });
  render();
  await openDialog({ title: "People with access", content: box, actions: [{ label: "Close", value: "close" }] });
};
