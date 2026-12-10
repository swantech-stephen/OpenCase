// Function Module: transcribeStatus, transcribeRecording, transcriptBlock, exportTranscript (issue #213)
// Transcribing a recording with the local Whisper service, and the transcript under the player in the page
// viewer: timestamped lines that seek the player, speakers you can rename, search, Add to chronology,
// Copy citation, and Export with a certificate. The logic is in transcript.js.

window.transcribeStatus = async function transcribeStatus() {
  const now = Date.now();
  if (transcribeStatus.cache && now - transcribeStatus.cache.at < 60000) return transcribeStatus.cache.value;
  let value = { available: false };
  try {
    const res = await fetch("/api/transcribe/status");
    if (res.ok) value = await res.json();
  } catch { /* offline or not signed in: not available */ }
  transcribeStatus.cache = { at: now, value };
  return value;
};

/**
 * Sends the recording on one exhibit page to the transcription service and waits for it, reporting progress to
 * onProgress(seconds). Stores page.transcript and page.rawText and resolves with the transcript; rejects with the
 * reason it couldn't.
 */
window.transcribeRecording = async function transcribeRecording(page, onProgress) {
  const original = page && page.original;
  if (!original || !original.id) throw new Error("The original recording isn't stored on the server, so it can't be transcribed. Attach the original first.");
  const start = await fetch(`/api/transcribe/${encodeURIComponent(original.id)}`, { method: "POST" });
  const begun = await start.json().catch(() => ({}));
  if (!start.ok) throw new Error(begun.error || `HTTP ${start.status}`);
  for (;;) {
    await new Promise(r => setTimeout(r, transcribeRecording.pollMs || 2000));
    const res = await fetch(`/api/transcribe/jobs/${encodeURIComponent(begun.job)}`);
    const job = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(job.error || `HTTP ${res.status}`);
    if (job.state === "error") throw new Error(job.error || "Transcription failed.");
    if (job.state === "done") {
      const t = Transcript.fromWhisper(job.result, { model: job.model, engine: job.engine });
      if (!t.segments.length) throw new Error("The transcription service heard no speech in this recording.");
      page.transcript = t;
      page.rawText = Transcript.toText(t);
      saveCaseState();
      return t;
    }
    if (onProgress) onProgress(job.seconds || 0);
  }
};

/** Downloads the transcript as a text file, with the certificate of transcription at the end */
window.exportTranscript = function exportTranscript(page, exhibit) {
  const t = page.transcript;
  const text = Transcript.exportText(t, {
    exhibitId: exhibit.id, description: exhibit.description || "",
    fileName: page.original ? page.original.name : page.sourceFile || "",
    sha256: page.original ? page.original.sha256 || "" : "",
    duration: page.media ? page.media.duration : null
  });
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${exhibit.id} transcript.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/**
 * The transcript part of a recording page in the page viewer. Without a transcript: a Transcribe button (when the
 * service is set up). With one: speakers, search, Export, and the lines. rerender() redraws the viewer page.
 */
window.transcriptBlock = function transcriptBlock({ page, player, exhibit, rerender, readOnly }) {
  const box = document.createElement("div");
  box.className = "pv-transcript-block";
  const t = page.transcript;

  if (!t) {
    if (readOnly) return box;
    const row = document.createElement("div");
    row.className = "pv-transcript-actions";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn";
    btn.textContent = "Transcribe";
    btn.hidden = true;
    const note = document.createElement("span");
    note.className = "pv-transcript-note";
    note.setAttribute("role", "status");
    row.append(btn, note);
    box.append(row);
    transcribeStatus().then(s => {
      if (!s.available) return;
      btn.hidden = false;
      note.textContent = page.original && page.original.id
        ? "Runs on your own server; the recording isn't sent anywhere else."
        : "Attach the original recording to transcribe it.";
      btn.disabled = !(page.original && page.original.id);
    });
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      note.textContent = "Transcribing…";
      try {
        await transcribeRecording(page, (secs) => { note.textContent = `Transcribing… ${Transcript.formatTime(secs)} so far`; });
        notify(`Transcribed ${exhibit.id}: ${page.transcript.segments.length} lines.`, "success");
        renderAll();
        rerender();
      } catch (err) {
        note.textContent = err.message;
        btn.disabled = false;
      }
    });
    return box;
  }

  // Speakers, each renameable
  const ids = Transcript.speakerIds(t);
  if (ids.length) {
    const speakers = document.createElement("div");
    speakers.className = "pv-transcript-speakers";
    ids.forEach((id, i) => {
      const input = document.createElement("input");
      input.className = "field-input";
      input.value = Transcript.speakerName(t, id);
      input.setAttribute("aria-label", `Name for speaker ${i + 1}`);
      input.readOnly = !!readOnly;
      input.addEventListener("change", () => {
        Transcript.renameSpeaker(t, id, input.value === `Speaker ${i + 1}` ? "" : input.value);
        page.rawText = Transcript.toText(t);
        saveCaseState();
        rerender();
      });
      speakers.append(input);
    });
    box.append(speakers);
  }

  const tools = document.createElement("div");
  tools.className = "pv-transcript-actions";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "field-input";
  search.placeholder = "Search the transcript";
  search.setAttribute("aria-label", "Search the transcript");
  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.className = "btn";
  exportBtn.textContent = "Export with certificate";
  exportBtn.addEventListener("click", () => exportTranscript(page, exhibit));
  const meta = document.createElement("span");
  meta.className = "pv-transcript-note";
  meta.textContent = `${t.segments.length} lines · ${[t.engine, t.model].filter(Boolean).join(" ") || "Whisper"}${t.language ? ` · ${t.language}` : ""}`;
  tools.append(search, exportBtn, meta);
  box.append(tools);

  const list = document.createElement("ol");
  list.className = "pv-transcript-lines";
  list.setAttribute("aria-label", "Transcript");
  t.segments.forEach((seg, i) => {
    const li = document.createElement("li");
    li.dataset.seg = String(i);
    const time = document.createElement("button");
    time.type = "button";
    time.className = "pv-time";
    time.textContent = Transcript.formatTime(seg.start);
    time.title = "Play from here";
    time.addEventListener("click", () => { player.currentTime = seg.start; player.play().catch(() => {}); });
    const who = Transcript.speakerName(t, seg.speaker);
    const speaker = document.createElement("span");
    speaker.className = "pv-speaker";
    speaker.textContent = who ? `${who}:` : "";
    const text = document.createElement("span");
    text.className = "pv-line-text";
    text.textContent = seg.text;
    const actions = document.createElement("span");
    actions.className = "pv-line-actions";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn btn-small";
    copy.textContent = "Cite";
    copy.title = `Copy #[${Transcript.cite(exhibit.id, seg.start)}]`;
    copy.addEventListener("click", async () => {
      const tag = `#[${Transcript.cite(exhibit.id, seg.start)}]`;
      try { await navigator.clipboard.writeText(tag); notify(`Copied ${tag}`, "success"); } catch { notify(tag, "info"); }
    });
    actions.append(copy);
    if (!readOnly) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "btn btn-small";
      add.textContent = "Add to chronology";
      add.addEventListener("click", () => {
        if (!caseData.timeline) caseData.timeline = [];
        caseData.timeline.push({ ...Transcript.chronologyFact(t, seg, exhibit.id), servedBy: PartySide.defaultSide("timeline", caseData.partyRole, "manual") });
        notify(`Added to the chronology as Fact ${caseData.timeline.length}: ${Transcript.cite(exhibit.id, seg.start)}.`, "success");
        saveCaseState();
        renderAll();
      });
      actions.append(add);
    }
    li.append(time, speaker, text, actions);
    list.append(li);
  });
  box.append(list);

  // Follow the player, and filter by the search
  let current = -1;
  player.addEventListener("timeupdate", () => {
    const at = Transcript.segmentAt(t, player.currentTime);
    if (at === current) return;
    list.querySelector("li.is-current")?.classList.remove("is-current");
    current = at;
    const li = at >= 0 ? list.querySelector(`li[data-seg="${at}"]`) : null;
    if (li) { li.classList.add("is-current"); if (!search.value) li.scrollIntoView({ block: "nearest" }); }
  });
  search.addEventListener("input", () => {
    const hits = search.value.trim() ? new Set(Transcript.search(t, search.value)) : null;
    list.querySelectorAll("li").forEach(li => { li.hidden = !!hits && !hits.has(Number(li.dataset.seg)); });
  });
  return box;
};
