// Recorder, a companion app (issue #1140), served at /companion/companion-recorder.js for companion.html. Records
// audio or video of something as it happens. When the recording stops, the phone takes its fingerprint (SHA-256)
// and keeps it with the file, so SuperSuit can show the file it received is the one recorded. It works with no
// signal (the recording waits on the phone). Before first use it shows that recording laws differ by state, with
// the general rule for the case's state, as information.
//
// It records in the page when the browser allows it (https), and otherwise opens the phone's own recorder or
// camera. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const canRecordHere = !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  box.innerHTML = `
    <section id="rcNotice" class="rc-notice" hidden>
      <h2>Before you record</h2>
      <p id="rcRule" class="rc-rule"></p>
      <p id="rcGeneral" class="phone-upload-note"></p>
      <button type="button" id="rcOk" class="phone-upload-button phone-upload-primary">I understand</button>
    </section>
    <section id="rcMain" hidden>
      <div id="rcLive" class="rc-live" hidden><span class="rc-dot" aria-hidden="true"></span> Recording <span id="rcTime">0:00</span>
        <video id="rcPreview" muted playsinline hidden></video>
        <button type="button" id="rcStop" class="phone-upload-button phone-upload-primary">Stop and save</button></div>
      <div id="rcStart" class="sc-row">
        ${canRecordHere
          ? `<button type="button" id="rcAudio" class="phone-upload-button phone-upload-primary">Record audio</button><button type="button" id="rcVideo" class="phone-upload-button">Record video</button>`
          : `<label class="phone-upload-button phone-upload-primary">Record audio<input type="file" id="rcAudioIn" accept="audio/*" capture hidden></label>
             <label class="phone-upload-button">Record video<input type="file" id="rcVideoIn" accept="video/*" capture="environment" hidden></label>`}
      </div>
      <label class="phone-upload-button rc-pick">Pick a recording<input type="file" id="rcPick" accept="audio/*,video/*" hidden></label>
      <label class="sc-field">What is it? (optional) <input type="text" id="rcTitle" maxlength="200" placeholder="Landlord at the door, the exchange, the phone call"></label>
      <p id="rcPrint" class="rc-print" hidden></p>
      <p class="phone-upload-note"><button type="button" id="rcAgain" class="btn-link">Show the note about recording laws again</button></p>
    </section>`;
  const $ = id => document.getElementById(id);
  const read = k => { try { return localStorage.getItem(`${key}-${k}`); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, v); } catch { /* private mode */ } };

  function showNotice(state) {
    const n = CompanionApps.recordingNotice(state);
    $("rcRule").textContent = n.rule;
    $("rcRule").hidden = !n.rule;
    $("rcGeneral").textContent = n.text.slice(n.rule ? n.rule.length + 1 : 0);
    $("rcNotice").hidden = false; $("rcMain").hidden = true;
  }
  $("rcOk").addEventListener("click", () => { write("noticed", "1"); $("rcNotice").hidden = true; $("rcMain").hidden = false; });
  $("rcAgain").addEventListener("click", () => showNotice(read("state")));

  // Fingerprint, then keep it on the phone and send
  async function keep(blob, media, seconds) {
    const type = (blob.type || (media === "video" ? "video/mp4" : "audio/mp4")).split(";")[0];
    const ext = { "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav", "video/quicktime": "mov", "audio/amr": "amr", "video/3gpp": "3gp", "audio/3gpp": "3gp" }[type] || (media === "video" ? "mp4" : "m4a");
    const stamp = CompanionApps.localDay() + " " + new Date().toTimeString().slice(0, 5).replace(":", ".");
    const file = new File([blob], blob.name || `${media === "video" ? "Video" : "Audio"} ${stamp}.${ext}`, { type });
    const sha256 = CompanionApps.sha256Hex(await file.arrayBuffer());
    const title = $("rcTitle").value.trim() || `${media === "video" ? "Video" : "Audio"} recording`;
    $("rcTitle").value = "";
    $("rcPrint").textContent = `Fingerprint (SHA-256) taken on this phone: ${sha256}`;
    $("rcPrint").hidden = false;
    await Companion.save({ kind: "recording", title, meta: { sha256, media, ...(seconds ? { seconds } : {}) } }, [file]);
  }

  // Recording in the page (https)
  let rec = null, chunks = [], started = 0, timer = null, stream = null;
  async function start(media) {
    try { stream = await navigator.mediaDevices.getUserMedia(media === "video" ? { audio: true, video: { facingMode: "environment" } } : { audio: true }); }
    catch { Companion.status("The phone didn't allow the microphone or camera. Allow it in the browser's settings, or use Pick a recording."); return; }
    chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      clearInterval(timer);
      $("rcLive").hidden = true; $("rcStart").hidden = false; $("rcPreview").hidden = true;
      const seconds = Math.round((Date.now() - started) / 1000);
      await keep(new Blob(chunks, { type: rec.mimeType || (media === "video" ? "video/webm" : "audio/webm") }), media, seconds);
    };
    if (media === "video") { $("rcPreview").srcObject = stream; $("rcPreview").hidden = false; $("rcPreview").play().catch(() => {}); }
    rec.start(1000);
    started = Date.now();
    $("rcLive").hidden = false; $("rcStart").hidden = true;
    timer = setInterval(() => { const s = Math.round((Date.now() - started) / 1000); $("rcTime").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 500);
  }
  if (canRecordHere) {
    $("rcAudio").addEventListener("click", () => start("audio"));
    $("rcVideo").addEventListener("click", () => start("video"));
    $("rcStop").addEventListener("click", () => { if (rec && rec.state !== "inactive") rec.stop(); });
  } else {
    $("rcAudioIn").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) keep(f, "audio"); });
    $("rcVideoIn").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) keep(f, "video"); });
  }
  $("rcPick").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; if (f) keep(f, /^video\//.test(f.type) ? "video" : "audio"); });

  // The case's state for the notice, kept for when there's no signal
  const begin = state => { if (state) write("state", state); if (read("noticed") === "1") { $("rcNotice").hidden = true; $("rcMain").hidden = false; } else showNotice(state || read("state")); };
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null))
    .then(out => begin(out && out.config && out.config.state)).catch(() => begin(""));
})();
