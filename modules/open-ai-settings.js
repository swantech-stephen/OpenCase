// Function Module: openAiSettings
// --- Settings dialog ---------------------------------------------------------------------------

window.openAiSettings = async function openAiSettings() {
  await fetchAiSettings();
  const providers = AIProviders.PROVIDERS;

  // Working copy; nothing is saved until Save
  const draft = {
    provider: aiSettings.provider,
    config: structuredClone(aiSettings.config),
    keys: {},          // newly typed keys, by provider
    removeKey: {}      // providers whose saved key should be deleted
  };
  const modelSuggestions = {};

  const dialog = document.createElement("dialog");
  dialog.className = "app-dialog";
  dialog.setAttribute("aria-labelledby", "aiSettingsTitle");
  dialog.innerHTML = `
    <form method="dialog" class="app-dialog-form" id="aiSettingsForm">
      <h2 id="aiSettingsTitle" class="app-dialog-title">AI settings</h2>
      <p class="panel-hint">Choose which AI model reads exhibits and drafts text. API keys are stored encrypted on the server and are never sent back to the browser.</p>
      <label class="field">
        <span class="field-label">Provider</span>
        <select id="aiProvider" class="field-input">
          ${Object.entries(providers).map(([id, p]) => `<option value="${esc(id)}">${esc(p.label)}</option>`).join("")}
        </select>
      </label>
      <p id="aiProviderHint" class="panel-hint"></p>
      <label class="field" id="aiUrlField">
        <span class="field-label">Endpoint address</span>
        <input id="aiBaseUrl" class="field-input" type="text" inputmode="url" placeholder="https://example.com/v1" autocomplete="off" spellcheck="false">
        <span id="aiUrlHint" class="panel-hint"></span>
      </label>
      <fieldset id="lmServers" class="lm-servers">
        <legend>More LM Studio servers</legend>
        <p class="panel-hint">Other computers running LM Studio, used together with the one above. Each AI request goes to the least busy server with room, and one that stops answering is skipped. Subagents then run as many at once as the servers take together, in place of the limit below. Load the same model on each, and turn on Serve on Local Network and Enable CORS in LM Studio.</p>
        <div id="lmMainAtOnceRow" class="lm-server-row">
          <span class="lm-server-address">The address above</span>
          <label class="lm-server-at-once">At once <input id="lmMainAtOnce" class="field-input" type="number" min="1" max="${LmStudioPool.MAX_AT_ONCE}" step="1" inputmode="numeric"></label>
        </div>
        <div id="lmServerRows"></div>
        <button type="button" id="lmAddServer" class="btn">+ Add a server</button>
      </fieldset>
      <label class="field">
        <span class="field-label">Model</span>
        <input id="aiModel" class="field-input" type="text" list="aiModelList" autocomplete="off" spellcheck="false">
        <datalist id="aiModelList"></datalist>
      </label>
      <label class="field" id="aiKeyField">
        <span class="field-label">API key</span>
        <input id="aiKey" class="field-input" type="password" autocomplete="off" spellcheck="false">
      </label>
      <div id="aiKeyActions" class="app-dialog-actions" style="justify-content: flex-start; margin-top: 0;">
        <button type="button" id="aiRemoveKey" class="btn">Remove saved key</button>
      </div>
      <label class="ai-auto-run">
        <input id="aiAutoRun" type="checkbox">
        <span>Run AI on new uploads automatically. When off, each document's own button (Analyze, Read the answer, Find dates, Ingest) runs it.</span>
      </label>
      <label class="ai-auto-run">
        <input id="ocrAuto" type="checkbox">
        <span>Read scanned pages with OCR when they're uploaded. OCR runs in this browser; nothing is sent. When off, a document's Read scanned pages button runs it.</span>
      </label>
      <fieldset class="agent-limits">
        <legend>Agent limits, per message</legend>
        <p class="panel-hint">How much the agent may do before it stops and asks you to say "continue". Tick Unlimited to let it work until it's done; you can always press Stop.</p>
        <p class="panel-hint" id="modelContextNote" hidden></p>
        <div class="agent-limit-row">
          <label class="field-label" for="modelContextSize">Model context size in tokens (leave empty to read it from LM Studio; type it for a cloud model or when LM Studio doesn't say)</label>
          <input id="modelContextSize" class="field-input" type="text" inputmode="numeric" placeholder="For example 8192">
        </div>
        <p class="panel-hint" id="modelProfileNote" data-model-profile></p>
        ${[["steps", "Steps (rounds of looking things up and acting)"], ["edits", "Changes to the case"], ["reanalyses", "Exhibit re-analyses (each reads page images with the AI)"], ["subagents", "Subagents per request (each works on one item with a fresh conversation)"], ["parallel", "Subagents running at the same time (1 runs them one after another)"], ["tools", "Tools offered per request (fewer suits a small model; the agent finds the others when it needs them)"]].map(([k, label]) => `
        <div class="agent-limit-row">
          <label class="field-label" for="agentLimit-${k}">${label}</label>
          <input id="agentLimit-${k}" class="field-input" type="number" min="1" step="1" inputmode="numeric">
          <label class="agent-limit-unlimited"><input id="agentLimitOff-${k}" type="checkbox"> Unlimited</label>
        </div>`).join("")}
      </fieldset>
      <details id="aiMeaning" class="ai-usage ai-meaning">
        <summary>Search by meaning</summary>
        <p class="panel-hint">Finds pages by what they mean, not only their exact words, for the search box, Find response and the agents. It needs an embedding model loaded in LM Studio (for example nomic-embed-text or bge-small), even when a cloud provider does the rest. Page text stays on your LM Studio computers; the index is kept in this browser.</p>
        <label class="field">
          <span class="field-label">Embedding model (blank turns it off)</span>
          <input id="aiEmbedModel" class="field-input" type="text" list="aiEmbedList" autocomplete="off" spellcheck="false" placeholder="text-embedding-nomic-embed-text-v1.5">
          <datalist id="aiEmbedList"></datalist>
        </label>
        <div class="app-dialog-actions" style="justify-content: flex-start; align-items: center; margin-top: 0;">
          <button type="button" id="aiMeaningUpdate" class="btn">Index this case now</button>
          <span id="aiMeaningStatus" class="panel-hint" role="status" style="margin: 0;"></span>
        </div>
      </details>
      <details id="aiSecond" class="ai-usage ai-second">
        <summary>Second reading</summary>
        <p class="panel-hint">Small models misread documents. With this on, what Find response, Read the answer and Check against filings read is read again, with a fresh prompt, before it's suggested: when both readings agree it shows "Confirmed by 2 models"; when they don't, you see both, with their pages, and pick one. Each suggestion costs one more AI request.</p>
        <label class="ai-auto-run"><input id="aiSecondOn" type="checkbox"> <span>Check what was read with a second reading</span></label>
        <label class="ai-auto-run"><input id="aiAskAgainOn" type="checkbox"> <span>Ask again when the readers disagree</span></label>
        <p class="panel-hint">When a bill, pay stub or form's text and the AI model read a field differently, the model is asked once more about that field alone. The answer is kept only if the page says it next to the field's name; it still goes to To check.</p>
        <label class="field">
          <span class="field-label">Model that checks (LM Studio; blank uses the same model)</span>
          <input id="aiCheckModel" class="field-input" type="text" list="aiCheckList" autocomplete="off" spellcheck="false" placeholder="a different model, loaded on any of your LM Studio computers">
          <datalist id="aiCheckList"></datalist>
        </label>
      </details>
      <details id="aiJobs" class="ai-usage ai-jobs">
        <summary>Model for each job</summary>
        <p class="panel-hint">LM Studio only. Send each kind of work to the model that does it best: a small fast model for quick, narrow jobs and a larger one for careful reading. Blank uses the model above. Tested models below shows which model scored best on each job. LM Studio loads a model on its first request when just-in-time loading is on; otherwise load it first.</p>
        <datalist id="aiJobList"></datalist>
        <div class="ai-jobs-list">${JobModels.JOBS.map(j => `
          <label class="field ai-job">
            <span class="field-label">${esc(j.label)} <span class="panel-hint">${esc(j.hint)}</span></span>
            <input id="aiJob-${j.id}" class="field-input" type="text" list="aiJobList" autocomplete="off" spellcheck="false" placeholder="the model above">
          </label>`).join("")}
        </div>
      </details>
      <details id="aiLearn" class="ai-usage ai-learn">
        <summary>Learn from my choices</summary>
        <p class="panel-hint">Each time you accept or dismiss a suggestion from Find response or Check against filings, it's remembered with this case. The next request sends the closest answers you accepted as examples, and the ones you dismissed as mistakes to avoid. Small models get noticeably better with a few examples. Examples from one case never go with another case's requests.</p>
        <label class="ai-auto-run"><input id="aiLearnOn" type="checkbox"> <span>Use my earlier choices as examples</span></label>
        <div id="aiLearnBody">${learnFromChoicesHtml()}</div>
      </details>
      <details id="aiUsage" class="ai-usage">
        <summary>Usage and cost</summary>
        <div id="aiUsageBody" class="ai-usage-body">${aiUsageHtml()}</div>
        <label class="field-label" for="aiPrices">Prices per million tokens, one model or provider per line (model = in / out)</label>
        <textarea id="aiPrices" class="field-input" rows="3" spellcheck="false" placeholder="gpt-4o = 2.50 / 10&#10;anthropic = 3 / 15"></textarea>
        <p class="panel-hint">Check your provider's price page; prices change. LM Studio runs on your own computers and costs nothing.</p>
        <label class="field-label" for="aiCap">Monthly spending cap in dollars (blank for none)</label>
        <input id="aiCap" class="field-input" type="number" min="0" step="0.01" inputmode="decimal">
        <p class="panel-hint">When this month's AI use reaches the cap, SuperSuit asks before sending more to a cloud provider.</p>
        <button type="button" id="aiUsageReset" class="btn">Reset the counts</button>
      </details>
      <details id="aiBench" class="ai-bench">
        <summary>Tested models</summary>
        <div id="aiBenchBody" class="ai-bench-body"><p class="panel-hint">Loading…</p></div>
      </details>
      <details id="aiReaderBench" class="ai-bench">
        <summary>Reader bench</summary>
        <div id="aiReaderBenchBody" class="ai-bench-body"></div>
      </details>
      <div id="aiJsonStats" class="ai-json-stats" role="status">${aiJsonStatsHtml()}</div>
      <div class="app-dialog-actions" style="justify-content: flex-start; align-items: center;">
        <button type="button" id="aiTest" class="btn">Test connection</button>
        <span id="aiTestResult" class="panel-hint" role="status" style="margin: 0;"></span>
      </div>
      <div class="app-dialog-actions">
        <button type="button" id="aiCancel" class="btn">Cancel</button>
        <button value="save" class="btn btn-primary">Save</button>
      </div>
    </form>
  `;
  document.body.appendChild(dialog);

  const $ = (id) => dialog.querySelector("#" + id);
  const providerEl = $("aiProvider"), modelEl = $("aiModel"), keyEl = $("aiKey"), urlEl = $("aiBaseUrl");
  const resultEl = $("aiTestResult");
  // Search by meaning: the embedding model, kept with the LM Studio settings whichever provider is chosen
  const embedEl = $("aiEmbedModel");
  embedEl.value = (draft.config.lmstudio && draft.config.lmstudio.embedModel) || "";
  $("aiSecondOn").checked = !!(draft.config.lmstudio && draft.config.lmstudio.secondCheck === "on");
  $("aiAskAgainOn").checked = !(draft.config.lmstudio && draft.config.lmstudio.askAgain === "off");
  $("aiLearnOn").checked = learnFromChoicesOn();
  $("aiLearnBody").addEventListener("click", e => {
    if (!e.target.closest("#aiLearnForget")) return;
    FeedbackMemory.clear(caseData);
    saveCaseState();
    $("aiLearnBody").innerHTML = learnFromChoicesHtml();
  });
  $("aiCheckModel").value = (draft.config.lmstudio && draft.config.lmstudio.checkModel) || "";
  const jobsNow = JobModels.clean(draft.config.lmstudio && draft.config.lmstudio.jobModels);
  JobModels.JOBS.forEach(j => { $(`aiJob-${j.id}`).value = jobsNow[j.id] || ""; });
  if (Object.keys(jobsNow).length) $("aiJobs").open = true;
  const fillJobList = async () => {
    try {
      const base = AIProviders.lmStudioBase((draft.config.lmstudio && draft.config.lmstudio.baseUrl) || "");
      const res = await fetch(base + "/models", { signal: AbortSignal.timeout(4000) });
      const models = AIProviders.parseModels("lmstudio", await res.json()).filter(m => !/embed/i.test(m));
      $("aiJobList").innerHTML = models.map(m => `<option value="${esc(m)}"></option>`).join("");
    } catch { /* LM Studio not running: the fields still take a typed name */ }
  };
  $("aiJobs").addEventListener("toggle", () => { if ($("aiJobs").open) fillJobList(); });
  $("aiSecond").addEventListener("toggle", async () => {
    if (!$("aiSecond").open) return;
    try {
      const base = AIProviders.lmStudioBase((draft.config.lmstudio && draft.config.lmstudio.baseUrl) || "");
      const res = await fetch(base + "/models", { signal: AbortSignal.timeout(4000) });
      const models = AIProviders.parseModels("lmstudio", await res.json()).filter(m => !/embed/i.test(m));
      $("aiCheckList").innerHTML = models.map(m => `<option value="${esc(m)}"></option>`).join("");
    } catch { /* LM Studio not running: the field still takes a typed name */ }
  });
  const meaningStatusEl = $("aiMeaningStatus");
  const showMeaningStatus = async () => {
    if (!meaningAvailable()) { meaningStatusEl.textContent = embedEl.value.trim() ? "Save to turn it on." : "Off."; return; }
    const p = window.meaningState.progress;
    if (p && p.running) { meaningStatusEl.textContent = `Indexing: ${p.done} of ${p.total} passages.`; return; }
    const st = await meaningStatus().catch(() => null);
    meaningStatusEl.textContent = st ? (st.missing ? `${st.indexed} of ${st.total} passages indexed.` : `All ${st.total} passages indexed.`) + (p && p.error ? ` Last try: ${p.error}` : "") : "";
  };
  $("aiMeaning").addEventListener("toggle", async () => {
    if (!$("aiMeaning").open) return;
    showMeaningStatus();
    try {
      const base = AIProviders.lmStudioBase((draft.config.lmstudio && draft.config.lmstudio.baseUrl) || "");
      const res = await fetch(base + "/models", { signal: AbortSignal.timeout(4000) });
      const models = AIProviders.parseModels("lmstudio", await res.json());
      const embeds = models.filter(m => /embed|bge|gte|e5-|minilm/i.test(m));
      $("aiEmbedList").innerHTML = (embeds.length ? embeds : models).map(m => `<option value="${esc(m)}"></option>`).join("");
    } catch { /* LM Studio not running: the field still takes a typed name */ }
  });
  $("aiMeaningUpdate").addEventListener("click", () => {
    if (!meaningAvailable()) { meaningStatusEl.textContent = "Pick an embedding model and save first."; return; }
    updateMeaningIndex().then(showMeaningStatus);
    showMeaningStatus();
  });
  const stopMeaningListen = onMeaningProgress(() => { if (dialog.isConnected) showMeaningStatus(); });
  dialog.addEventListener("close", stopMeaningListen);

  $("aiReaderBench").addEventListener("toggle", () => { if ($("aiReaderBench").open && !$("aiReaderBenchBody").childElementCount) renderReaderBench($("aiReaderBenchBody")); });
  renderAiBenchSuggestions($("aiBenchBody"), ({ provider, model }) => {
    if (providerEl.querySelector(`option[value="${provider}"]`)) { providerEl.value = provider; providerEl.dispatchEvent(new Event("change")); }
    modelEl.value = model;
    modelEl.focus();
  }, ({ job, model }) => {
    // The best tested model for one job goes in Model for each job
    const field = $(`aiJob-${job}`);
    if (!field) return;
    $("aiJobs").open = true;
    field.value = model;
    field.focus();
  });

  // Extra LM Studio servers: one row each (address, how many requests at once)
  const serverRowHtml = (srv = {}) => `
    <div class="lm-server-row">
      <input class="field-input lm-server-url" type="text" inputmode="url" placeholder="192.168.1.21:1234" autocomplete="off" spellcheck="false" aria-label="Server address" value="${esc(srv.baseUrl || "")}">
      <label class="lm-server-at-once">At once <input class="field-input lm-server-parallel" type="number" min="1" max="${LmStudioPool.MAX_AT_ONCE}" step="1" inputmode="numeric" value="${esc(String(srv.parallel || LmStudioPool.DEFAULT_AT_ONCE))}"></label>
      <button type="button" class="btn lm-server-remove" title="Remove this server" aria-label="Remove this server">✕</button>
    </div>`;
  const syncServerRows = () => {
    const rows = $("lmServerRows").children.length;
    $("lmMainAtOnceRow").style.display = rows ? "" : "none";
    $("lmAddServer").disabled = rows >= LmStudioPool.MAX_SERVERS;
  };
  const fillServers = (cfg = {}) => {
    $("lmServerRows").innerHTML = (cfg.servers || []).map(serverRowHtml).join("");
    $("lmMainAtOnce").value = cfg.parallel || LmStudioPool.DEFAULT_AT_ONCE;
    syncServerRows();
  };
  const readServers = () => [...$("lmServerRows").children].map(row => ({
    baseUrl: row.querySelector(".lm-server-url").value.trim(),
    parallel: parseInt(row.querySelector(".lm-server-parallel").value, 10) || LmStudioPool.DEFAULT_AT_ONCE
  })).filter(srv => srv.baseUrl);
  $("lmAddServer").addEventListener("click", () => {
    $("lmServerRows").insertAdjacentHTML("beforeend", serverRowHtml());
    syncServerRows();
    $("lmServerRows").lastElementChild.querySelector("input").focus();
  });
  $("lmServerRows").addEventListener("click", e => {
    const btn = e.target.closest(".lm-server-remove");
    if (!btn) return;
    btn.closest(".lm-server-row").remove();
    syncServerRows();
  });
  $("aiPrices").value = aiUsagePricesText();
  $("aiCap").value = aiUsageCap() || "";
  $("aiPrices").addEventListener("change", () => { setAiUsageSettings({ prices: $("aiPrices").value }); $("aiUsageBody").innerHTML = aiUsageHtml(); });
  $("aiUsageReset").addEventListener("click", async () => {
    if (!(await confirmDialog({ title: "Reset the AI usage counts?", message: "This month's and earlier months' counts are cleared on this computer.", confirmLabel: "Reset", danger: true }))) return;
    resetAiUsage();
    $("aiUsageBody").innerHTML = aiUsageHtml();
  });
  $("aiAutoRun").checked = aiAutoRunEnabled();
  $("ocrAuto").checked = ocrAutoEnabled();
  // What the agent has to work inside: the context LM Studio loaded the model with, when it says
  // How requests are sized for this model (#574); updates as a size is typed
  const sizeEl = $("modelContextSize");
  const typed = modelContextOverride();
  sizeEl.value = typed ? String(typed) : "";
  let detected = 0;
  const showProfile = () => { $("modelProfileNote").textContent = ModelProfile.describe(ModelProfile.profile(detected, { override: sizeEl.value })); };
  showProfile();
  sizeEl.addEventListener("input", showProfile);
  if (typeof detectedModelContextTokens === "function") detectedModelContextTokens().then(t => { detected = t || 0; showProfile(); }).catch(() => {});
  if (typeof detectedModelContextTokens === "function") detectedModelContextTokens().then(tokens => {
    const note = $("modelContextNote");
    if (!note || !tokens) return;
    note.hidden = false;
    note.textContent = `Your model is loaded with a context of ${tokens.toLocaleString()} tokens. The agent keeps each request inside it by shortening older results.${tokens < 12000 ? " That is small for agent work: if your computer has the memory, load the model with 16,000 or more in LM Studio." : ""}`;
  }).catch(() => {});
  const limits = agentLimits();
  Object.keys(limits).forEach(k => {
    const input = $(`agentLimit-${k}`), off = $(`agentLimitOff-${k}`);
    const unlimited = limits[k] === Infinity;
    off.checked = unlimited;
    input.value = unlimited ? "" : limits[k];
    input.disabled = unlimited;
    input.placeholder = unlimited ? "Unlimited" : "";
    off.addEventListener("change", () => {
      input.disabled = off.checked;
      input.placeholder = off.checked ? "Unlimited" : "";
      if (off.checked) input.value = "";
      else if (!input.value) input.value = ChatAgent.DEFAULT_LIMITS[k];
    });
  });

  const setResult = (text, ok) => {
    resultEl.textContent = text;
    resultEl.style.color = ok === true ? "var(--success)" : ok === false ? "var(--danger)" : "";
  };

  // Copy what is on screen into the draft for the provider being shown
  const readFields = () => {
    const p = providerEl.dataset.shown;
    if (!p) return;
    draft.config[p] = { ...(draft.config[p] || {}), model: modelEl.value.trim() };
    if (p === "custom" || p === "lmstudio") draft.config[p].baseUrl = urlEl.value.trim();
    if (p === "lmstudio") {
      draft.config[p].servers = readServers();
      draft.config[p].parallel = parseInt($("lmMainAtOnce").value, 10) || LmStudioPool.DEFAULT_AT_ONCE;
    }
    if (keyEl.value.trim()) { draft.keys[p] = keyEl.value.trim(); delete draft.removeKey[p]; }
  };

  const showProvider = (p) => {
    providerEl.dataset.shown = p;
    draft.provider = p;
    const meta = providers[p];
    const needsKey = p !== "lmstudio";
    const savedKey = !!aiSettings.hasKey[p] && !draft.removeKey[p];

    $("aiProviderHint").textContent = AI_PROVIDER_HINTS[p];
    $("aiUrlField").style.display = p === "custom" || p === "lmstudio" ? "" : "none";
    $("aiUrlField").querySelector(".field-label").textContent = p === "lmstudio" ? "LM Studio address" : "Endpoint address";
    urlEl.placeholder = p === "lmstudio" ? "http://localhost:1234/v1 (this computer)" : "https://example.com/v1";
    $("aiUrlHint").textContent = p === "lmstudio"
      ? `Leave blank for this computer. For another machine, enter its address and port, such as 192.168.1.20:1234.${location.protocol === "https:" ? " SuperSuit is open over https, so the browser may block a plain http:// address; use an https address for LM Studio, or open SuperSuit over http on your network." : ""}`
      : "";
    $("aiKeyField").style.display = needsKey ? "" : "none";
    $("aiKeyActions").style.display = needsKey && savedKey ? "" : "none";

    urlEl.value = (draft.config[p] && draft.config[p].baseUrl) || "";
    $("lmServers").style.display = p === "lmstudio" ? "" : "none";
    if (p === "lmstudio") fillServers(draft.config[p] || {});
    modelEl.value = (draft.config[p] && draft.config[p].model) || meta.defaultModel;
    modelEl.placeholder = p === "custom" ? "Model name your server expects" : meta.defaultModel;

    keyEl.value = draft.keys[p] || "";
    keyEl.placeholder = savedKey ? "A key is saved. Leave blank to keep it." : p === "custom" ? "Optional" : "Paste your API key";
    $("aiKeyField").querySelector(".field-label").textContent = p === "custom" ? "API key (optional)" : "API key";

    $("aiModelList").innerHTML = (modelSuggestions[p] || []).map(m => `<option value="${esc(m)}"></option>`).join("");
    setResult("", null);
  };

  providerEl.value = draft.provider;
  showProvider(draft.provider);

  providerEl.addEventListener("change", () => {
    readFields();
    showProvider(providerEl.value);
  });

  $("aiRemoveKey").addEventListener("click", () => {
    const p = providerEl.value;
    draft.removeKey[p] = true;
    delete draft.keys[p];
    showProvider(p);
    setResult("The saved key will be removed when you save.", null);
  });

  $("aiTest").addEventListener("click", async () => {
    readFields();
    const p = providerEl.value;
    const model = (draft.config[p] && draft.config[p].model) || "";
    const testBtn = $("aiTest");
    testBtn.disabled = true;
    setResult("Testing…", null);
    try {
      let models, modelFound = true;
      if (p === "lmstudio") {
        const base = AIProviders.lmStudioBase(urlEl.value);
        const res = await fetch(base + "/models", { signal: AbortSignal.timeout(4000) });
        if (!res.ok) throw new Error(`LM Studio answered with HTTP ${res.status}.`);
        models = AIProviders.parseModels("lmstudio", await res.json());
        modelFound = !model || !models.length || models.includes(model);
        // Each extra server must answer and have the model too
        const extra = LmStudioPool.servers(draft.config.lmstudio).slice(1);
        if (extra.length) {
          const checks = await Promise.all(extra.map(async srv => {
            try {
              const r = await fetch(srv.base + "/models", { signal: AbortSignal.timeout(4000) });
              if (!r.ok) return `${srv.base}: HTTP ${r.status}`;
              const list = AIProviders.parseModels("lmstudio", await r.json());
              return model && list.length && !list.includes(model) ? `${srv.base}: "${model}" isn't loaded` : "";
            } catch { return `${srv.base}: not reachable`; }
          }));
          const bad = checks.filter(Boolean);
          if (providerEl.value !== p) return;
          $("aiModelList").innerHTML = models.map(m => `<option value="${esc(m)}"></option>`).join("");
          if (!modelFound) setResult(`Connected, but "${model}" isn't in the list of models. Pick one from the Model field.`, false);
          else if (bad.length) setResult(`The main server works, but ${bad.length} of ${extra.length} more ${extra.length === 1 ? "server doesn't" : "servers don't"}: ${bad.join("; ")}.`, false);
          else setResult(`Connected to all ${extra.length + 1} servers. They take ${LmStudioPool.capacity(LmStudioPool.servers(draft.config.lmstudio))} requests at once.`, true);
          modelSuggestions[p] = models;
          return;
        }
      } else {
        const res = await fetch("/api/ai/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: p,
            model,
            baseUrl: p === "custom" ? urlEl.value.trim() : undefined,
            apiKey: draft.removeKey[p] ? undefined : draft.keys[p]
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `The test failed (HTTP ${res.status}).`);
        models = data.models || [];
        modelFound = data.modelFound;
      }
      modelSuggestions[p] = models;
      if (providerEl.value !== p) return; // the provider was changed while the test ran
      $("aiModelList").innerHTML = models.map(m => `<option value="${esc(m)}"></option>`).join("");
      if (!modelFound) setResult(`Connected, but "${model}" isn't in the list of models. Pick one from the Model field.`, false);
      else setResult(models.length ? `Connected. ${models.length} models available.` : "Connected.", true);
    } catch (err) {
      if (providerEl.value !== p) return;
      const unreachable = err instanceof TypeError || err.name === "TimeoutError" || err.name === "AbortError";
      setResult(p === "lmstudio" && unreachable
        ? `Couldn't reach LM Studio at ${AIProviders.lmStudioBase(urlEl.value)}. Start its server and load a model${urlEl.value.trim() ? "; on another machine, turn on Serve on Local Network and Enable CORS in LM Studio" : ""}.`
        : err.message, false);
    } finally {
      testBtn.disabled = false;
    }
  });

  const saved = await new Promise(resolve => {
    let done = false;
    const finish = async (value) => {
      if (done) return;
      done = true;
      if (value === "save") {
        readFields();
        draft.config.lmstudio = { ...(draft.config.lmstudio || {}), embedModel: embedEl.value.trim(), secondCheck: $("aiSecondOn").checked ? "on" : "off", askAgain: $("aiAskAgainOn").checked ? "on" : "off", checkModel: $("aiCheckModel").value.trim(),
          jobModels: JobModels.clean(Object.fromEntries(JobModels.JOBS.map(j => [j.id, $(`aiJob-${j.id}`).value]))) };
        setAiAutoRun($("aiAutoRun").checked);
        setLearnFromChoices($("aiLearnOn").checked);
        setOcrAuto($("ocrAuto").checked);
        const chosen = {};
        Object.keys(ChatAgent.DEFAULT_LIMITS).forEach(k => {
          chosen[k] = $(`agentLimitOff-${k}`).checked ? 0 : ($(`agentLimit-${k}`).value || ChatAgent.DEFAULT_LIMITS[k]);
        });
        setAgentLimits(chosen);
        setModelContextOverride($("modelContextSize").value);
        setAiUsageSettings({ prices: $("aiPrices").value, cap: $("aiCap").value });
        try {
          await saveAiSettings(draft);
          notify("AI settings saved.", "success");
        } catch (err) {
          notify(err.message, "error");
          value = null;
        }
      }
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value === "save");
    };
    dialog.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      finish(e.submitter && e.submitter.value);
    });
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish(null); });
    $("aiCancel").addEventListener("click", () => finish(null));
    dialog.showModal();
    providerEl.focus();
  });

  if (saved && typeof checkAiAvailability === "function") await checkAiAvailability();
  return saved;
}
