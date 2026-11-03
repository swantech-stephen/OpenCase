// AI provider settings: which provider and model the app uses, and the settings dialog.
// Loaded after ui.js and ai-providers.js, before app.js.
// API keys live on the server (encrypted, per user). The browser only ever learns whether one is saved.

const AI_PROVIDER_HINTS = {
  lmstudio: "Runs on this computer. Start the local server in LM Studio and load a model. Nothing leaves this computer.",
  openai: "Get a key from platform.openai.com. Your case text and exhibit images are sent to OpenAI.",
  anthropic: "Get a key from console.anthropic.com. Your case text and exhibit images are sent to Anthropic.",
  gemini: "Get a key from aistudio.google.com. Your case text and exhibit images are sent to Google.",
  custom: "Any server that supports the OpenAI chat completions API, such as Ollama, vLLM or OpenRouter. Include the /v1 part of the address."
};

let aiSettings = { provider: "lmstudio", config: {}, hasKey: {}, keysUnreadable: false };

/** Loads the saved provider, model and which keys exist. Falls back to LM Studio if the server can't be reached. */
async function fetchAiSettings() {
  try {
    const res = await fetch("/api/ai/settings");
    if (res.ok) aiSettings = await res.json();
  } catch {
    /* keep the current settings */
  }
  return aiSettings;
}

function aiModelFor(provider, config = aiSettings.config) {
  return (config[provider] && config[provider].model) || AIProviders.PROVIDERS[provider].defaultModel;
}

/** Model name to send for the active provider. */
function activeAiModel() {
  return aiModelFor(aiSettings.provider);
}

function activeAiLabel() {
  return AIProviders.PROVIDERS[aiSettings.provider].label;
}

/** True when the active cloud provider has what it needs (key, or endpoint address for a custom one). */
function cloudProviderConfigured() {
  const p = aiSettings.provider;
  if (p === "custom") return !!(aiSettings.config.custom && aiSettings.config.custom.baseUrl);
  return !!aiSettings.hasKey[p];
}

/** Sends a chat payload through the server, which adds the saved key. Resolves with the answer text. */
async function cloudChat(payload) {
  let res;
  try {
    res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload: { messages: payload.messages, temperature: payload.temperature, response_format: payload.response_format } })
    });
  } catch {
    throw new Error("Couldn't reach the OpenCase server. Check your connection and try again.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (res.status === 401 || res.status === 403) throw new Error("Your session has expired. Reload the page and log in again.");
  if (res.status === 413) throw new Error("That request is too large to send. Try again with fewer pages.");
  if (!res.ok) throw new Error((data && data.error) || `AI request failed (HTTP ${res.status}).`);
  return data.content;
}

// --- Settings dialog ---------------------------------------------------------------------------

async function openAiSettings() {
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
        <input id="aiBaseUrl" class="field-input" type="url" placeholder="https://example.com/v1" autocomplete="off" spellcheck="false">
      </label>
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

  const setResult = (text, ok) => {
    resultEl.textContent = text;
    resultEl.style.color = ok === true ? "var(--success)" : ok === false ? "var(--danger)" : "";
  };

  // Copy what is on screen into the draft for the provider being shown
  const readFields = () => {
    const p = providerEl.dataset.shown;
    if (!p) return;
    draft.config[p] = { ...(draft.config[p] || {}), model: modelEl.value.trim() };
    if (p === "custom") draft.config.custom.baseUrl = urlEl.value.trim();
    if (keyEl.value.trim()) { draft.keys[p] = keyEl.value.trim(); delete draft.removeKey[p]; }
  };

  const showProvider = (p) => {
    providerEl.dataset.shown = p;
    draft.provider = p;
    const meta = providers[p];
    const needsKey = p !== "lmstudio";
    const savedKey = !!aiSettings.hasKey[p] && !draft.removeKey[p];

    $("aiProviderHint").textContent = AI_PROVIDER_HINTS[p];
    $("aiUrlField").style.display = p === "custom" ? "" : "none";
    $("aiKeyField").style.display = needsKey ? "" : "none";
    $("aiKeyActions").style.display = needsKey && savedKey ? "" : "none";

    urlEl.value = (draft.config.custom && draft.config.custom.baseUrl) || "";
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
        const res = await fetch(LM_STUDIO_URL.replace(/\/chat\/completions$/, "/models"), { signal: AbortSignal.timeout(4000) });
        if (!res.ok) throw new Error(`LM Studio answered with HTTP ${res.status}.`);
        models = AIProviders.parseModels("lmstudio", await res.json());
        modelFound = !model || !models.length || models.includes(model);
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
      setResult(p === "lmstudio" && unreachable ? "Couldn't reach LM Studio. Start its local server and load a model." : err.message, false);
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

async function saveAiSettings(draft) {
  const keys = { ...draft.keys };
  Object.keys(draft.removeKey).forEach(p => { if (draft.removeKey[p]) keys[p] = ""; });

  let res;
  try {
    res = await fetch("/api/ai/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: draft.provider, config: draft.config, keys })
    });
  } catch {
    throw new Error("Couldn't reach the OpenCase server to save the settings.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Couldn't save the settings (HTTP ${res.status}).`);
  aiSettings = data;
}
