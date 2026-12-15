// AI provider layer, shared by the browser (settings modal) and the server (/api/ai/* proxy).
//
// Every AI call in the app is an OpenAI-style chat payload: { model, messages, temperature, response_format }.
// This module turns that payload into each provider's native request, and turns the reply back into text.
// Structured output keeps working everywhere:
//   OpenAI    -> response_format json_schema (strict)
//   Anthropic -> one forced tool whose input_schema is the schema
//   Gemini    -> generationConfig.responseSchema
//   Custom    -> json_schema, falling back to json_object plus the schema in the prompt
//
// Dual-format: require()d by the server and tests, imported as a module in the browser (sets window.AIProviders).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AIProviders = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PROVIDERS = {
    lmstudio: {
      label: "LM Studio (local)",
      name: "LM Studio",
      defaultModel: "google/gemma-4-12b-qat",
      defaultBaseUrl: "http://localhost:1234/v1",
      needsKey: false
    },
    openai: {
      label: "OpenAI",
      name: "OpenAI",
      defaultModel: "gpt-4o",
      defaultBaseUrl: "https://api.openai.com/v1",
      needsKey: true
    },
    anthropic: {
      label: "Anthropic Claude",
      name: "Claude",
      defaultModel: "claude-sonnet-5-5",
      defaultBaseUrl: "https://api.anthropic.com/v1",
      needsKey: true
    },
    gemini: {
      label: "Google Gemini",
      name: "Gemini",
      defaultModel: "gemini-2.5-flash",
      defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      needsKey: true
    },
    custom: {
      label: "Custom endpoint (OpenAI-compatible)",
      name: "The custom endpoint",
      defaultModel: "",
      defaultBaseUrl: "",
      needsKey: false
    }
  };
  const CLOUD_PROVIDERS = ["openai", "anthropic", "gemini", "custom"];

  const ANTHROPIC_VERSION = "2023-06-01";
  const ANTHROPIC_MAX_TOKENS = 8192;
  const ANTHROPIC_TOOL = "respond";
  const DEFAULT_TIMEOUT_MS = 120000;

  class AIError extends Error {
    constructor(message, { code = "error", status = 502 } = {}) {
      super(message);
      this.name = "AIError";
      this.code = code;
      this.status = status;
    }
  }

  // --- Small helpers -----------------------------------------------------------------------------

  function trimSlash(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  /** Base URL for a provider: the saved one for custom, the vendor default otherwise. */
  function baseUrlFor(provider, settings) {
    if (provider === "custom") return trimSlash(settings.baseUrl);
    return trimSlash(PROVIDERS[provider].defaultBaseUrl);
  }

  function textOf(content) {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    return content.filter(b => b && b.type === "text").map(b => b.text).join("\n");
  }

  /** Parses "data:image/png;base64,AAAA" into { mime, data }, or null for anything else. */
  function parseDataUri(uri) {
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(String(uri || ""));
    return m ? { mime: m[1], data: m[2] } : null;
  }

  function imageUrlOf(block) {
    return typeof block.image_url === "string" ? block.image_url : block.image_url && block.image_url.url;
  }

  /** The JSON schema inside an OpenAI-style response_format, or null when none was asked for. */
  function schemaOf(responseFormat) {
    return (responseFormat && responseFormat.json_schema && responseFormat.json_schema.schema) || null;
  }

  /**
   * Copy of a JSON schema cleaned for a vendor: drops non-string descriptions (the orchestrator can pass
   * null) and the keys the vendor rejects. `strict` makes objects closed with every property required,
   * which OpenAI's strict mode demands.
   */
  function cleanSchema(schema, { strict = false, dropKeys = [] } = {}) {
    if (Array.isArray(schema)) return schema.map(s => cleanSchema(s, { strict, dropKeys }));
    if (!schema || typeof schema !== "object") return schema;
    const out = {};
    for (const [key, value] of Object.entries(schema)) {
      if (dropKeys.includes(key)) continue;
      if (key === "description" && typeof value !== "string") continue;
      if (key === "properties" && value && typeof value === "object") {
        out.properties = {};
        for (const [name, sub] of Object.entries(value)) out.properties[name] = cleanSchema(sub, { strict, dropKeys });
      } else {
        out[key] = cleanSchema(value, { strict, dropKeys });
      }
    }
    if (strict && out.type === "object" && out.properties) {
      out.additionalProperties = false;
      out.required = Object.keys(out.properties);
    }
    return out;
  }

  /** Gemini's responseSchema is an OpenAPI subset with upper-case type names. */
  function toGeminiSchema(schema) {
    const cleaned = cleanSchema(schema, { dropKeys: ["additionalProperties", "strict", "$schema", "title"] });
    const upper = (node) => {
      if (Array.isArray(node)) return node.map(upper);
      if (!node || typeof node !== "object") return node;
      const out = {};
      for (const [key, value] of Object.entries(node)) {
        if (key === "type" && typeof value === "string") out.type = value.toUpperCase();
        else if (key === "properties") out.properties = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, upper(v)]));
        else out[key] = upper(value);
      }
      return out;
    };
    return upper(cleaned);
  }

  // --- Request builders (OpenAI-style payload -> vendor request) ---------------------------------

  function openAiBody(payload, settings, { provider, jsonObjectFallback = false } = {}) {
    const model = settings.model || PROVIDERS[provider].defaultModel;
    const body = { model, messages: payload.messages };
    // The o-series and gpt-5 models only accept the default temperature
    if (payload.temperature != null && !(provider === "openai" && /^(o\d|gpt-5)/i.test(model))) {
      body.temperature = payload.temperature;
    }
    const schema = schemaOf(payload.response_format);
    if (payload.response_format) {
      if (jsonObjectFallback) {
        body.response_format = { type: "json_object" };
        body.messages = [
          { role: "system", content: `Reply with a single JSON object that matches this JSON schema:\n${JSON.stringify(schema)}` },
          ...payload.messages
        ];
      } else if (provider === "openai") {
        body.response_format = {
          type: "json_schema",
          json_schema: {
            name: payload.response_format.json_schema.name || "response",
            strict: true,
            schema: cleanSchema(schema, { strict: true })
          }
        };
      } else {
        body.response_format = payload.response_format;
      }
    }
    return body;
  }

  function anthropicContent(content) {
    if (typeof content === "string") return [{ type: "text", text: content }];
    const blocks = [];
    for (const block of content || []) {
      if (block.type === "text") {
        if (block.text) blocks.push({ type: "text", text: block.text });
      } else if (block.type === "image_url") {
        const img = parseDataUri(imageUrlOf(block));
        if (img) blocks.push({ type: "image", source: { type: "base64", media_type: img.mime, data: img.data } });
      }
    }
    return blocks.length ? blocks : [{ type: "text", text: "(empty)" }];
  }

  function anthropicRequest(payload, settings, apiKey) {
    const system = payload.messages.filter(m => m.role === "system").map(m => textOf(m.content)).join("\n\n");
    const messages = payload.messages
      .filter(m => m.role !== "system")
      .map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: anthropicContent(m.content) }));
    const body = {
      model: settings.model || PROVIDERS.anthropic.defaultModel,
      max_tokens: ANTHROPIC_MAX_TOKENS,
      messages
    };
    if (system) body.system = system;
    if (payload.temperature != null) body.temperature = Math.min(1, Math.max(0, payload.temperature));
    const schema = schemaOf(payload.response_format);
    if (schema) {
      body.tools = [{
        name: ANTHROPIC_TOOL,
        description: "Return the final answer as structured data.",
        input_schema: cleanSchema(schema, { dropKeys: ["strict"] })
      }];
      body.tool_choice = { type: "tool", name: ANTHROPIC_TOOL };
    }
    return {
      url: `${baseUrlFor("anthropic", settings)}/messages`,
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION },
      body
    };
  }

  function geminiParts(content) {
    if (typeof content === "string") return [{ text: content }];
    const parts = [];
    for (const block of content || []) {
      if (block.type === "text") {
        if (block.text) parts.push({ text: block.text });
      } else if (block.type === "image_url") {
        const img = parseDataUri(imageUrlOf(block));
        if (img) parts.push({ inlineData: { mimeType: img.mime, data: img.data } });
      }
    }
    return parts.length ? parts : [{ text: "(empty)" }];
  }

  function geminiRequest(payload, settings, apiKey) {
    const model = encodeURIComponent((settings.model || PROVIDERS.gemini.defaultModel).replace(/^models\//, ""));
    const system = payload.messages.filter(m => m.role === "system").map(m => textOf(m.content)).join("\n\n");
    const body = {
      contents: payload.messages
        .filter(m => m.role !== "system")
        .map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: geminiParts(m.content) })),
      generationConfig: {}
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (payload.temperature != null) body.generationConfig.temperature = Math.min(2, Math.max(0, payload.temperature));
    const schema = schemaOf(payload.response_format);
    if (schema) {
      body.generationConfig.responseMimeType = "application/json";
      body.generationConfig.responseSchema = toGeminiSchema(schema);
    }
    return {
      url: `${baseUrlFor("gemini", settings)}/models/${model}:generateContent`,
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body
    };
  }

  /**
   * Native request for one chat call: { url, headers, body }.
   * `opts.jsonObjectFallback` is the custom-endpoint retry for servers that reject json_schema.
   */
  function buildRequest(provider, settings, apiKey, payload, opts = {}) {
    if (provider === "anthropic") return anthropicRequest(payload, settings, apiKey);
    if (provider === "gemini") return geminiRequest(payload, settings, apiKey);
    if (provider === "openai" || provider === "custom" || provider === "lmstudio") {
      const base = baseUrlFor(provider, settings);
      const url = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
      const headers = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;
      return { url, headers, body: openAiBody(payload, settings, { provider, jsonObjectFallback: !!opts.jsonObjectFallback }) };
    }
    throw new AIError(`Unknown AI provider: ${provider}`, { code: "bad_request", status: 400 });
  }

  /** Request that lists models; used for "Test connection" and to fill the model suggestions. */
  function buildModelsRequest(provider, settings, apiKey) {
    if (provider === "anthropic") {
      return { url: `${baseUrlFor(provider, settings)}/models?limit=100`, headers: { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION } };
    }
    if (provider === "gemini") {
      return { url: `${baseUrlFor(provider, settings)}/models?pageSize=200`, headers: { "x-goog-api-key": apiKey } };
    }
    const base = baseUrlFor(provider, settings).replace(/\/chat\/completions$/, "");
    const headers = apiKey ? { authorization: `Bearer ${apiKey}` } : {};
    return { url: `${base}/models`, headers };
  }

  // --- Response parsing (vendor reply -> text) ---------------------------------------------------

  function parseModels(provider, json) {
    if (provider === "gemini") {
      return (json.models || [])
        .filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
        .map(m => String(m.name || "").replace(/^models\//, ""))
        .filter(Boolean);
    }
    return (json.data || []).map(m => m.id).filter(Boolean);
  }

  /** Text of the model's answer. Structured answers come back as a JSON string. */
  function parseResponse(provider, json, label = PROVIDERS[provider] && PROVIDERS[provider].name) {
    if (provider === "anthropic") {
      const blocks = json.content || [];
      const tool = blocks.find(b => b.type === "tool_use");
      if (tool) return JSON.stringify(tool.input);
      const text = blocks.filter(b => b.type === "text").map(b => b.text).join("");
      if (text) return text;
      if (json.stop_reason === "refusal") throw new AIError(`${label} declined to answer this request.`, { code: "refused" });
      throw new AIError(`${label} returned an empty answer.`, { code: "empty" });
    }
    if (provider === "gemini") {
      if (json.promptFeedback && json.promptFeedback.blockReason) {
        throw new AIError(`${label} blocked this request (${json.promptFeedback.blockReason}).`, { code: "refused" });
      }
      const cand = (json.candidates || [])[0];
      const text = cand && cand.content && cand.content.parts ? cand.content.parts.map(p => p.text || "").join("") : "";
      if (text) return text;
      const why = cand && cand.finishReason ? ` (${cand.finishReason})` : "";
      throw new AIError(`${label} returned an empty answer${why}.`, { code: "empty" });
    }
    const message = json.choices && json.choices[0] && json.choices[0].message;
    if (message && message.refusal) throw new AIError(`${label} declined to answer: ${message.refusal}`, { code: "refused" });
    const content = message && message.content;
    const text = typeof content === "string" ? content : Array.isArray(content) ? textOf(content) : "";
    if (!text) throw new AIError(`${label} returned an empty answer.`, { code: "empty" });
    return text;
  }

  // --- Errors ------------------------------------------------------------------------------------

  /** Best human-readable message from a vendor error body. */
  function vendorMessage(bodyText) {
    try {
      const j = JSON.parse(bodyText);
      const m = (j.error && (j.error.message || (typeof j.error === "string" && j.error))) || j.message;
      if (m) return String(m).slice(0, 300);
    } catch { /* not JSON */ }
    return String(bodyText || "").trim().slice(0, 300);
  }

  /** Plain-language AIError for a non-2xx reply. */
  function errorFromResponse(provider, status, bodyText, retryAfter = "") {
    const label = PROVIDERS[provider].name;
    const detail = vendorMessage(bodyText);
    if (status === 401 || status === 403) {
      return new AIError(`${label} rejected the API key. Check it in AI settings.`, { code: "bad_key", status: 502 });
    }
    if (status === 429) {
      const wait = retryAfter ? ` Try again in ${retryAfter} seconds.` : " Wait a moment and try again.";
      return new AIError(`${label} rate limit reached.${wait}`, { code: "rate_limit", status: 429 });
    }
    if (status === 404) {
      return new AIError(`${label} could not find that model or address. Check the model name in AI settings.${detail ? ` (${detail})` : ""}`, { code: "not_found", status: 502 });
    }
    if (status === 408 || status === 504) {
      return new AIError(`${label} took too long to respond.`, { code: "timeout", status: 504 });
    }
    if (status >= 500) {
      return new AIError(`${label} is having problems (HTTP ${status}). Try again shortly.`, { code: "unavailable", status: 502 });
    }
    return new AIError(`${label} rejected the request (HTTP ${status})${detail ? `: ${detail}` : ""}.`, { code: "rejected", status: 502 });
  }

  function errorFromException(provider, err, timeoutMs) {
    const label = PROVIDERS[provider].name;
    if (err instanceof AIError) return err;
    if (err && (err.name === "AbortError" || err.name === "TimeoutError")) {
      return new AIError(`${label} did not answer within ${Math.round(timeoutMs / 1000)} seconds.`, { code: "timeout", status: 504 });
    }
    return new AIError(`Could not reach ${label}. Check the internet connection${provider === "custom" ? " and the endpoint address" : ""}.`, { code: "network", status: 502 });
  }

  // --- Calls (fetch is injected so tests can mock it) --------------------------------------------

  async function send(provider, req, method, fetchImpl, timeoutMs) {
    let res;
    try {
      res = await fetchImpl(req.url, {
        method,
        headers: req.headers,
        body: method === "POST" ? JSON.stringify(req.body) : undefined,
        redirect: "error",
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
      });
    } catch (err) {
      throw errorFromException(provider, err, timeoutMs);
    }
    let text;
    try {
      text = await res.text();
    } catch (err) {
      throw errorFromException(provider, err, timeoutMs);
    }
    if (!res.ok) throw errorFromResponse(provider, res.status, text, res.headers && res.headers.get ? res.headers.get("retry-after") || "" : "");
    try {
      return JSON.parse(text);
    } catch {
      throw new AIError(`${PROVIDERS[provider].name} sent a reply that could not be read.`, { code: "bad_reply" });
    }
  }

  /** Tokens the provider reports for a reply: { in, out }, or null when it sends none (AI usage meter, #366) */
  function usageOf(provider, json) {
    if (!json || typeof json !== "object") return null;
    if (provider === "anthropic" && json.usage) return { in: json.usage.input_tokens || 0, out: json.usage.output_tokens || 0 };
    if (provider === "gemini" && json.usageMetadata) return { in: json.usageMetadata.promptTokenCount || 0, out: json.usageMetadata.candidatesTokenCount || 0 };
    if (json.usage && (json.usage.prompt_tokens != null || json.usage.completion_tokens != null)) return { in: json.usage.prompt_tokens || 0, out: json.usage.completion_tokens || 0 };
    return null;
  }

  /** One chat call. Resolves with the answer text; throws AIError with a user-ready message. onUsage gets the tokens. */
  async function callProvider({ provider, settings, apiKey, payload, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS, onUsage = null }) {
    if (!PROVIDERS[provider]) throw new AIError(`Unknown AI provider: ${provider}`, { code: "bad_request", status: 400 });
    let req = buildRequest(provider, settings, apiKey, payload);
    let json;
    try {
      json = await send(provider, req, "POST", fetchImpl, timeoutMs);
    } catch (err) {
      // Some OpenAI-compatible servers only know json_object; retry once with the schema in the prompt
      if (provider === "custom" && payload.response_format && err.code === "rejected") {
        req = buildRequest(provider, settings, apiKey, payload, { jsonObjectFallback: true });
        json = await send(provider, req, "POST", fetchImpl, timeoutMs);
      } else {
        throw err;
      }
    }
    if (onUsage) { try { onUsage(usageOf(provider, json)); } catch { /* the meter never breaks a call */ } }
    return parseResponse(provider, json);
  }

  /** Lists models to confirm the key and address work. Resolves with the model ids. */
  async function testConnection({ provider, settings, apiKey, fetchImpl = fetch, timeoutMs = 20000 }) {
    if (!PROVIDERS[provider]) throw new AIError(`Unknown AI provider: ${provider}`, { code: "bad_request", status: 400 });
    const req = buildModelsRequest(provider, settings, apiKey);
    const json = await send(provider, req, "GET", fetchImpl, timeoutMs);
    return parseModels(provider, json);
  }

  /**
   * LM Studio's API base from what the user typed: "192.168.1.20:1234", "http://pc.local:1234" or a full
   * ".../v1" address. Adds http:// and /v1 when they're missing; blank means this computer.
   */
  function lmStudioBase(input) {
    let url = String(input || "").trim();
    if (!url) return PROVIDERS.lmstudio.defaultBaseUrl;
    // A bare address ("192.168.1.20") is LM Studio's usual http on port 1234
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = "http://" + (/^(?:\[[^\]]+\]|[^/:]+)(?:\/|$)/.test(url) ? url.replace(/^(\[[^\]]+\]|[^/:]+)/, "$1:1234") : url);
    url = trimSlash(url).replace(/\/(chat\/completions|models)$/, "");
    try {
      const u = new URL(url);
      if (u.pathname === "/" || u.pathname === "") url = trimSlash(url) + "/v1";
    } catch { /* left as typed; the connection test reports it */ }
    return trimSlash(url);
  }

  return {
    PROVIDERS, CLOUD_PROVIDERS, AIError, lmStudioBase,
    cleanSchema, toGeminiSchema,
    buildRequest, buildModelsRequest, parseResponse, parseModels,
    errorFromResponse, callProvider, testConnection, usageOf
  };
});
