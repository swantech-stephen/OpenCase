// Witness statement link, a companion app (issue #1137), served at /companion/companion-witness.js for companion.html.
// One link per witness, made from their statement in SuperSuit (People → Statement), with an end date. The page says
// plainly what this is and who will see it, shows the questions from the statement sheet, and lets the witness
// answer in their own words (typing, or the keyboard's microphone), add photos, files or a voice recording, then read
// the declaration made from their answers and sign it on the screen with the date and place. The signed text is
// fingerprinted (SHA-256) on the phone, so SuperSuit can show it arrived unchanged. Answers are kept on the phone as
// they type, and everything waits on the phone with no signal like the other apps.
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const $ = id => document.getElementById(id);
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  document.body.classList.add("cp-one-time");
  const off = document.querySelector("#cpOff p");
  if (off) off.textContent = "Ask the person who sent it for a new link. Anything still waiting on this phone stays here.";

  let cfg = read("config", null);
  let answers = read("answers", {});      // question text → answer
  let files = [];                         // photos, files and recordings to send
  let strokes = 0;

  function draw() {
    if (!cfg) { box.innerHTML = `<p class="phone-upload-note">Loading the questions…</p>`; return; }
    const until = cfg.expires ? new Date(cfg.expires).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "";
    box.innerHTML = `
      <section class="wt-intro">
        <h2>Hello${cfg.name ? `, ${esc(cfg.name)}` : ""}</h2>
        <p>You're being asked for your account of what you saw or heard. What you write here goes only to the person who sent you this link, for their case. If they use it, it may be shown to the court and to the other side.</p>
        <ul>
          <li>Answer in your own words. Say only what you saw, heard or did yourself, and say so when you're not sure.</li>
          <li>Skip anything you don't know. You don't have to sign anything.</li>
          <li>To speak instead of typing, tap the microphone on your keyboard.</li>
        </ul>
        ${until ? `<p class="phone-upload-note">This link works until ${esc(until)}.</p>` : ""}
      </section>
      <ol class="wt-questions">${cfg.questions.map((q, i) => `
        <li><label for="wtA${i}">${esc(q)}</label><textarea id="wtA${i}" data-q="${i}" rows="3">${esc(answers[q] || "")}</textarea></li>`).join("")}</ol>
      <label class="sc-field">Anything else you want to say (optional) <textarea id="wtMore" rows="3">${esc(answers["__more"] || "")}</textarea></label>
      <section class="wt-files">
        <h3>Photos, files or a voice recording (optional)</h3>
        <div class="sc-row">
          <label class="phone-upload-button">Take a photo<input type="file" id="wtPhoto" accept="image/*" capture="environment" hidden></label>
          <label class="phone-upload-button">Pick files<input type="file" id="wtPick" multiple accept="image/*,application/pdf,audio/*,video/*" hidden></label>
          <label class="phone-upload-button">Record my voice<input type="file" id="wtVoice" accept="audio/*" capture hidden></label>
        </div>
        <ul id="wtFiles" class="sh-files"></ul>
      </section>
      <button type="button" id="wtReview" class="phone-upload-button phone-upload-primary sc-save">Read my declaration</button>
      <section id="wtSign" class="wt-sign" hidden>
        <h3>Your declaration</h3>
        <p class="phone-upload-note">This is made only from your answers above, one paragraph each. Read every paragraph. If something isn't right, change your answer above and read it again.</p>
        <pre id="wtText" class="wt-text"></pre>
        ${cfg.notary ? `<p class="phone-upload-note">This court may need a signature like this to be notarized; the person who sent the link will tell you if it is.</p>` : ""}
        <label class="sc-field">Your full name <input type="text" id="wtName" maxlength="120" value="${esc(cfg.name || "")}" autocomplete="name"></label>
        <label class="sc-field">Today's date <input type="date" id="wtDate"></label>
        <label class="sc-field">Where you are signing (city and state) <input type="text" id="wtPlace" maxlength="200" placeholder="Macon, Georgia"></label>
        <label class="wt-check"><input type="checkbox" id="wtTrue"> I have read every paragraph. It is true, and in my own words.</label>
        <p class="sc-field">Sign here with your finger</p>
        <canvas id="wtPad" class="wt-pad" width="600" height="200" aria-label="Signature pad"></canvas>
        <button type="button" id="wtClear" class="btn-link">Clear the signature</button>
        <button type="button" id="wtSend" class="phone-upload-button phone-upload-primary sc-save" disabled>Sign and send</button>
      </section>
      <button type="button" id="wtUnsigned" class="phone-upload-button sc-save">Send my answers without signing</button>
      <p id="wtDone" class="sh-got" hidden></p>`;
    $("wtDate").value = CompanionApps.localDay();
    listFiles();
    pad();
  }

  const answerList = () => {
    const list = cfg.questions.map(q => ({ q, a: String(answers[q] || "").trim() }));
    if (String(answers["__more"] || "").trim()) list.push({ q: "Anything else", a: String(answers["__more"]).trim() });
    return list;
  };
  const declarationText = () => CompanionApps.witnessDeclaration(cfg, answerList(), { signer: $("wtName").value.trim(), signedOn: $("wtDate").value, place: $("wtPlace").value.trim() });
  const ready = () => { $("wtSend").disabled = !($("wtTrue").checked && strokes && $("wtName").value.trim() && $("wtPlace").value.trim() && $("wtDate").value); };

  function listFiles() {
    $("wtFiles").innerHTML = files.map((f, i) => `<li><span>${esc(f.name)}</span> <button type="button" class="btn-link" data-drop="${i}">Remove</button></li>`).join("");
  }

  function pad() {
    const c = $("wtPad"), g = c.getContext("2d");
    g.lineWidth = 3; g.lineCap = "round"; g.strokeStyle = "#111";
    let down = false;
    const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)]; };
    c.addEventListener("pointerdown", e => { down = true; c.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...at(e)); });
    c.addEventListener("pointermove", e => { if (!down) return; g.lineTo(...at(e)); g.stroke(); });
    const up = () => { if (down) { down = false; strokes++; ready(); } };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    $("wtClear").addEventListener("click", () => { g.clearRect(0, 0, c.width, c.height); strokes = 0; ready(); });
  }

  async function send(signed) {
    const list = answerList();
    if (!list.some(x => x.a)) { $("wtDone").hidden = false; $("wtDone").textContent = "Write at least one answer first."; return; }
    const out = { answers: list };
    const meta = { personId: cfg.personId, signed: signed ? "yes" : "no" };
    const sendFiles = files.slice();
    if (signed) {
      out.declaration = declarationText();
      Object.assign(meta, { signer: $("wtName").value.trim(), signedOn: $("wtDate").value, place: $("wtPlace").value.trim(), sha256: CompanionApps.sha256Hex(new TextEncoder().encode(out.declaration)) });
      const blob = await new Promise(resolve => $("wtPad").toBlob(resolve, "image/png"));
      sendFiles.push(new File([blob], "signature.png", { type: "image/png" }));
    }
    $("wtSend").disabled = true; $("wtUnsigned").disabled = true;
    await Companion.save({ kind: "statement", title: `Statement of ${(signed && meta.signer) || cfg.name || "a witness"}`, text: JSON.stringify(out), meta }, sendFiles);
    files = [];
    listFiles();
    $("wtDone").hidden = false;
    $("wtDone").textContent = signed ? "Thank you. Your signed declaration is saved and goes to the person who asked as soon as there's signal." : "Thank you. Your answers are saved and go to the person who asked as soon as there's signal.";
    $("wtUnsigned").disabled = false;
  }

  box.addEventListener("input", ev => {
    const t = ev.target;
    if (t.dataset.q != null) { answers[cfg.questions[Number(t.dataset.q)]] = t.value; write("answers", answers); }
    else if (t.id === "wtMore") { answers["__more"] = t.value; write("answers", answers); }
    if (!$("wtSign").hidden && (t.dataset.q != null || t.id === "wtMore" || ["wtName", "wtPlace", "wtDate"].includes(t.id))) $("wtText").textContent = declarationText();
    if (["wtName", "wtPlace", "wtDate", "wtTrue"].includes(t.id)) ready();
  });
  box.addEventListener("change", ev => {
    const t = ev.target;
    if (t.id === "wtTrue") ready();
    if (["wtPhoto", "wtPick", "wtVoice"].includes(t.id)) {
      for (const f of t.files) if (files.length < 19) files.push(new File([f], f.name || (t.id === "wtVoice" ? "Voice recording.m4a" : "Photo.jpg"), { type: f.type || "application/octet-stream" }));
      t.value = "";
      listFiles();
    }
  });
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.drop != null) { files.splice(Number(b.dataset.drop), 1); listFiles(); }
    else if (b.id === "wtReview") { $("wtSign").hidden = false; $("wtText").textContent = declarationText(); $("wtSign").scrollIntoView({ behavior: "smooth" }); }
    else if (b.id === "wtSend") send(true);
    else if (b.id === "wtUnsigned") send(false);
  });

  // The questions come from the link, and are kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.questions)) return;
    const fresh = !cfg;
    cfg = out.config;
    write("config", cfg);
    if (fresh) draw();
  }).catch(() => {});
  draw();
})();
