// Function Module: openAccountSecurity (issue #178)
// Security: two-factor sign-in with an authenticator app (and recovery codes), the browsers signed in to this account,
// and the recent sign-in history. With { required: true } it explains that the administrator requires two-factor sign-in.
window.openAccountSecurity = async function openAccountSecurity({ required = false } = {}) {
  const api = async (url, body) => {
    const res = await fetch(url, body === undefined ? { credentials: "same-origin" } : {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    return out;
  };
  let info;
  try { info = await api("/api/account/security"); } catch (err) { notify(`Couldn't load the security settings: ${err.message}`, "error"); return; }

  const box = document.createElement("div");
  box.className = "account-security";
  let setup = null;        // { secret, otpauth } while setting up
  let codes = null;        // recovery codes to show once
  let asking = null;       // "disable" | "codes" while asking for the password
  let error = "";
  const when = t => (t ? new Date(`${String(t).replace(" ", "T")}Z`).toLocaleString(uiLocale()) : "");
  const browserOf = ua => {
    const u = String(ua || "");
    const name = /Edg\//.test(u) ? "Edge" : /Chrome\//.test(u) ? "Chrome" : /Firefox\//.test(u) ? "Firefox" : /Safari\//.test(u) ? "Safari" : "Browser";
    const os = /Windows/.test(u) ? "Windows" : /Mac OS X/.test(u) ? "Mac" : /Android/.test(u) ? "Android" : /iPhone|iPad/.test(u) ? "iOS" : /Linux/.test(u) ? "Linux" : "";
    return os ? `${name} on ${os}` : name;
  };

  const twoFactorHtml = () => {
    if (codes) return `
      <p><strong>Save these recovery codes</strong> somewhere safe, such as a password manager. Each works once if you lose your phone. They won't be shown again.</p>
      <pre class="account-security-codes">${codes.map(esc).join("\n")}</pre>
      <button type="button" class="btn" data-act="copy-codes">Copy codes</button> <button type="button" class="btn" data-act="codes-done">I've saved them</button>`;
    if (setup) return `
      <ol class="account-security-steps">
        <li>In an authenticator app (such as Google Authenticator, Microsoft Authenticator or 1Password), add an account with this key:
          <div class="account-security-key">${esc(setup.secret.replace(/(.{4})/g, "$1 ").trim())}</div>
          <span class="muted">On a phone you can open <a href="${esc(setup.otpauth)}">this link</a> instead.</span></li>
        <li>Enter the 6-digit code it shows: <input type="text" class="field-input account-security-code" inputmode="numeric" autocomplete="one-time-code" placeholder="123456" aria-label="Code from your authenticator app">
          <button type="button" class="btn btn-primary" data-act="enable">Turn on</button> <button type="button" class="btn" data-act="cancel-setup">Cancel</button></li>
      </ol>`;
    if (!info.twoFactor) return `
      <p>${required ? "<strong>Your administrator requires two-factor sign-in.</strong> Set it up to keep using SuperSuit. " : ""}Off. With it on, signing in also needs a code from an authenticator app on your phone.</p>
      <button type="button" class="btn btn-primary" data-act="setup">Set up two-factor sign-in</button>`;
    const pw = asking ? `
      <div class="account-security-password">
        <input type="password" class="field-input" autocomplete="current-password" placeholder="Your password" aria-label="Your password">
        <button type="button" class="btn ${asking === "disable" ? "btn-danger" : "btn-primary"}" data-act="confirm-${asking}">${asking === "disable" ? "Turn off" : "Make new codes"}</button>
        <button type="button" class="btn" data-act="cancel-password">Cancel</button>
      </div>` : "";
    return `
      <p><strong>On.</strong> ${info.recoveryCodesLeft} recovery code${info.recoveryCodesLeft === 1 ? "" : "s"} left.</p>
      ${asking ? pw : `<button type="button" class="btn" data-act="codes">Make new recovery codes</button>
      ${info.required ? `<span class="muted">Your administrator requires it, so it can't be turned off.</span>` : `<button type="button" class="btn" data-act="disable">Turn off</button>`}`}`;
  };

  const render = () => {
    box.innerHTML = `
      ${error ? `<p class="account-security-error" role="alert">${esc(error)}</p>` : ""}
      <section><h3>Two-factor sign-in</h3>${twoFactorHtml()}</section>
      <section>
        <h3>Signed in</h3>
        <ul class="account-security-list">
          ${info.sessions.map(s => `<li>${esc(browserOf(s.userAgent))}${s.current ? " <strong>(this browser)</strong>" : ""} <span class="muted">· ${esc(s.ip || "unknown address")} · last active ${esc(when(s.lastSeen))}</span></li>`).join("")}
        </ul>
        ${info.sessions.length > 1 ? `<button type="button" class="btn" data-act="sign-out-others">Sign out everywhere else</button>` : ""}
      </section>
      <section>
        <h3>Recent sign-ins</h3>
        <table class="account-security-history">
          <thead><tr><th>When</th><th>What</th><th>From</th></tr></thead>
          <tbody>${info.history.map(h => `<tr><td>${esc(when(h.at))}</td><td>${esc(h.outcome)}</td><td>${esc(browserOf(h.userAgent))} · ${esc(h.ip || "")}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">None yet.</td></tr>`}</tbody>
        </table>
      </section>`;
  };
  const refresh = async () => { info = await api("/api/account/security"); };

  box.addEventListener("click", async ev => {
    const act = ev.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    error = "";
    try {
      if (act === "setup") setup = await api("/api/account/2fa/setup", {});
      else if (act === "cancel-setup") setup = null;
      else if (act === "enable") {
        const out = await api("/api/account/2fa/enable", { code: box.querySelector(".account-security-code").value.trim() });
        setup = null; codes = out.recoveryCodes; await refresh();
      } else if (act === "copy-codes") { await navigator.clipboard?.writeText(codes.join("\n")); notify("Recovery codes copied.", "success"); return; }
      else if (act === "codes-done") { codes = null; }
      else if (act === "disable" || act === "codes") asking = act;
      else if (act === "cancel-password") asking = null;
      else if (act === "confirm-disable" || act === "confirm-codes") {
        const password = box.querySelector(".account-security-password input").value;
        if (act === "confirm-disable") await api("/api/account/2fa/disable", { password });
        else codes = (await api("/api/account/2fa/recovery-codes", { password })).recoveryCodes;
        asking = null; await refresh();
      } else if (act === "sign-out-others") {
        await api("/api/account/sessions/sign-out-others", {});
        await refresh();
        notify("Signed out of every other browser.", "success");
      }
    } catch (err) {
      error = err.message;
    }
    render();
    if (setup && act === "setup") box.querySelector(".account-security-code")?.focus();
  });
  box.addEventListener("keydown", ev => {
    if (ev.key !== "Enter" || ev.target.tagName !== "INPUT") return;
    ev.preventDefault();
    box.querySelector(ev.target.closest(".account-security-password") ? "[data-act^=confirm-]" : "[data-act=enable]")?.click();
  });

  render();
  await openDialog({ title: "Security", content: box, actions: [{ label: "Close", value: "close" }] });
};
