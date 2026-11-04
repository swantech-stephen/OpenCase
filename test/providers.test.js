// Run with: npm test
// Request/response mapping for every provider, with fetch mocked. No network, no real keys.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/ai-providers");

const orchestratorFormat = {
  type: "json_schema",
  json_schema: {
    name: "case_orchestrator_decision",
    strict: true,
    schema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["REIMPORT_EXHIBIT", "COMPLETE"], description: null },
        reasoning: { type: "string", description: "Why this action was chosen." },
        payload: {
          type: "object",
          properties: {
            targets: {
              type: "array",
              items: { type: "object", properties: { exhibit: { type: "string" }, pages: { type: "array", items: { type: "integer" } } }, required: ["exhibit", "pages"] }
            },
            question: { type: "string" }
          },
          required: ["targets", "question"]
        }
      },
      required: ["action", "reasoning", "payload"]
    }
  }
};

const IMG = "data:image/png;base64,QUJD";
const payload = {
  model: "ignored",
  temperature: 0.9,
  messages: [
    { role: "system", content: "You are an orchestrator." },
    { role: "user", content: [{ type: "text", text: "Look at this" }, { type: "image_url", image_url: { url: IMG } }] }
  ],
  response_format: orchestratorFormat
};

const decision = { action: "COMPLETE", reasoning: "done", payload: { targets: [], question: "" } };

/** fetch stand-in that replays canned replies and records the calls */
function mockFetch(...replies) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const r = replies.shift();
    if (r instanceof Error) throw r;
    const text = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    return { ok: (r.status || 200) < 400, status: r.status || 200, headers: new Map(Object.entries(r.headers || {})), text: async () => text };
  };
  fn.calls = calls;
  return fn;
}

// --- OpenAI ---

test("openai: strict json_schema, bearer auth, null descriptions dropped", () => {
  const req = P.buildRequest("openai", { model: "gpt-4o" }, "sk-test", payload);
  assert.equal(req.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(req.headers.authorization, "Bearer sk-test");
  assert.equal(req.body.model, "gpt-4o");
  assert.equal(req.body.temperature, 0.9);
  assert.deepEqual(req.body.messages, payload.messages);
  const rf = req.body.response_format;
  assert.equal(rf.type, "json_schema");
  assert.equal(rf.json_schema.strict, true);
  assert.equal(rf.json_schema.name, "case_orchestrator_decision");
  assert.equal(rf.json_schema.schema.additionalProperties, false);
  assert.equal("description" in rf.json_schema.schema.properties.action, false);
  const target = rf.json_schema.schema.properties.payload.properties.targets.items;
  assert.equal(target.additionalProperties, false);
  assert.deepEqual(target.required, ["exhibit", "pages"]);
  // the caller's schema is not modified
  assert.equal(orchestratorFormat.json_schema.schema.additionalProperties, undefined);
});

test("openai: reasoning models omit temperature; default model applies", () => {
  assert.equal("temperature" in P.buildRequest("openai", { model: "gpt-5-mini" }, "k", payload).body, false);
  assert.equal("temperature" in P.buildRequest("openai", { model: "o3" }, "k", payload).body, false);
  assert.equal(P.buildRequest("openai", {}, "k", payload).body.model, P.PROVIDERS.openai.defaultModel);
});

test("openai: reads the message text and surfaces refusals", () => {
  assert.equal(P.parseResponse("openai", { choices: [{ message: { content: "hi" } }] }), "hi");
  assert.throws(() => P.parseResponse("openai", { choices: [{ message: { content: null, refusal: "no" } }] }), /declined/);
  assert.throws(() => P.parseResponse("openai", { choices: [{ message: { content: "" } }] }), /empty answer/);
});

// --- Anthropic ---

test("anthropic: Messages API request with system, images and a forced tool", () => {
  const req = P.buildRequest("anthropic", { model: "claude-sonnet-5-5" }, "sk-ant", payload);
  assert.equal(req.url, "https://api.anthropic.com/v1/messages");
  assert.equal(req.headers["x-api-key"], "sk-ant");
  assert.equal(req.headers["anthropic-version"], "2023-06-01");
  const b = req.body;
  assert.equal(b.model, "claude-sonnet-5-5");
  assert.equal(b.system, "You are an orchestrator.");
  assert.ok(b.max_tokens > 0);
  assert.equal(b.temperature, 0.9);
  assert.equal(b.messages.length, 1);
  assert.equal(b.messages[0].role, "user");
  assert.deepEqual(b.messages[0].content, [
    { type: "text", text: "Look at this" },
    { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } }
  ]);
  assert.equal(b.tools.length, 1);
  assert.deepEqual(b.tool_choice, { type: "tool", name: b.tools[0].name });
  assert.equal(b.tools[0].input_schema.type, "object");
  assert.equal("description" in b.tools[0].input_schema.properties.action, false);
});

test("anthropic: default model is claude-sonnet-5-5; temperature is clamped; plain calls have no tool", () => {
  const req = P.buildRequest("anthropic", {}, "k", { messages: [{ role: "user", content: "hi" }], temperature: 1.5 });
  assert.equal(req.body.model, "claude-sonnet-5-5");
  assert.equal(req.body.temperature, 1);
  assert.equal(req.body.tools, undefined);
  assert.equal("system" in req.body, false);
});

test("anthropic: tool input becomes the JSON answer; plain text passes through", () => {
  const viaTool = P.parseResponse("anthropic", { content: [{ type: "text", text: "thinking" }, { type: "tool_use", name: "respond", input: decision }] });
  assert.deepEqual(JSON.parse(viaTool), decision);
  assert.equal(P.parseResponse("anthropic", { content: [{ type: "text", text: "Hello" }] }), "Hello");
  assert.throws(() => P.parseResponse("anthropic", { content: [], stop_reason: "refusal" }), /declined/);
});

// --- Gemini ---

test("gemini: generateContent with key header, system instruction, inline images and responseSchema", () => {
  const req = P.buildRequest("gemini", { model: "gemini-2.5-flash" }, "g-key", payload);
  assert.equal(req.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
  assert.equal(req.headers["x-goog-api-key"], "g-key");
  assert.equal(req.url.includes("g-key"), false);
  const b = req.body;
  assert.deepEqual(b.systemInstruction, { parts: [{ text: "You are an orchestrator." }] });
  assert.deepEqual(b.contents, [{ role: "user", parts: [{ text: "Look at this" }, { inlineData: { mimeType: "image/png", data: "QUJD" } }] }]);
  assert.equal(b.generationConfig.temperature, 0.9);
  assert.equal(b.generationConfig.responseMimeType, "application/json");
  const schema = b.generationConfig.responseSchema;
  assert.equal(schema.type, "OBJECT");
  assert.equal(schema.properties.action.type, "STRING");
  assert.equal(schema.properties.payload.properties.targets.type, "ARRAY");
  assert.equal(schema.properties.payload.properties.targets.items.properties.pages.items.type, "INTEGER");
  assert.deepEqual(schema.properties.action.enum, ["REIMPORT_EXHIBIT", "COMPLETE"]);
  assert.equal(JSON.stringify(schema).includes("additionalProperties"), false);
  assert.equal(JSON.stringify(schema).includes("strict"), false);
});

test("gemini: assistant turns map to the model role; models/ prefix is tolerated", () => {
  const req = P.buildRequest("gemini", { model: "models/gemini-2.5-pro" }, "k", {
    messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }]
  });
  assert.ok(req.url.endsWith("/models/gemini-2.5-pro:generateContent"));
  assert.deepEqual(req.body.contents.map(c => c.role), ["user", "model"]);
  assert.equal(req.body.generationConfig.responseSchema, undefined);
});

test("gemini: joins candidate text, reports blocks and empty answers", () => {
  assert.equal(P.parseResponse("gemini", { candidates: [{ content: { parts: [{ text: "{\"a\":" }, { text: "1}" }] } }] }), "{\"a\":1}");
  assert.throws(() => P.parseResponse("gemini", { promptFeedback: { blockReason: "SAFETY" } }), /blocked/);
  assert.throws(() => P.parseResponse("gemini", { candidates: [{ finishReason: "MAX_TOKENS" }] }), /empty answer \(MAX_TOKENS\)/);
});

// --- Custom endpoint ---

test("custom: posts to <base>/chat/completions, key optional", () => {
  const withKey = P.buildRequest("custom", { baseUrl: "https://example.test/v1/", model: "llama3" }, "tok", payload);
  assert.equal(withKey.url, "https://example.test/v1/chat/completions");
  assert.equal(withKey.headers.authorization, "Bearer tok");
  assert.equal(withKey.body.model, "llama3");
  assert.deepEqual(withKey.body.response_format, payload.response_format);

  const noKey = P.buildRequest("custom", { baseUrl: "http://localhost:11434/v1/chat/completions", model: "m" }, "", payload);
  assert.equal(noKey.url, "http://localhost:11434/v1/chat/completions");
  assert.equal("authorization" in noKey.headers, false);
});

test("custom: retries with json_object and the schema in the prompt when json_schema is rejected", async () => {
  const f = mockFetch(
    { status: 400, body: { error: { message: "response_format.type must be json_object" } } },
    { body: { choices: [{ message: { content: JSON.stringify(decision) } }] } }
  );
  const text = await P.callProvider({ provider: "custom", settings: { baseUrl: "https://x.test/v1", model: "m" }, apiKey: "", payload, fetchImpl: f });
  assert.deepEqual(JSON.parse(text), decision);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[1].body.response_format, { type: "json_object" });
  assert.equal(f.calls[1].body.messages[0].role, "system");
  assert.match(f.calls[1].body.messages[0].content, /REIMPORT_EXHIBIT/);
});

// --- End to end through callProvider ---

test("callProvider returns the structured decision for each provider", async () => {
  const cases = [
    ["openai", { choices: [{ message: { content: JSON.stringify(decision) } }] }],
    ["anthropic", { content: [{ type: "tool_use", name: "respond", input: decision }] }],
    ["gemini", { candidates: [{ content: { parts: [{ text: JSON.stringify(decision) }] } }] }],
    ["custom", { choices: [{ message: { content: JSON.stringify(decision) } }] }]
  ];
  for (const [provider, reply] of cases) {
    const f = mockFetch({ body: reply });
    const text = await P.callProvider({ provider, settings: { baseUrl: "https://x.test/v1", model: "m" }, apiKey: "k", payload, fetchImpl: f });
    assert.deepEqual(JSON.parse(text), decision, provider);
    assert.equal(f.calls[0].init.method, "POST");
    assert.equal(f.calls[0].init.redirect, "error");
  }
});

// --- Errors ---

test("a rejected key, rate limit, missing model, server error and timeout read clearly", async () => {
  const run = (reply) => P.callProvider({ provider: "openai", settings: {}, apiKey: "k", payload, fetchImpl: mockFetch(reply) });

  await assert.rejects(run({ status: 401, body: { error: { message: "Incorrect API key provided: sk-abc" } } }),
    (e) => e.code === "bad_key" && e.status === 502 && /rejected the API key/.test(e.message) && !e.message.includes("sk-abc"));
  await assert.rejects(run({ status: 429, headers: { "retry-after": "12" }, body: "slow down" }),
    (e) => e.code === "rate_limit" && e.status === 429 && /12 seconds/.test(e.message));
  await assert.rejects(run({ status: 404, body: { error: { message: "model not found" } } }), (e) => e.code === "not_found" && /model/.test(e.message));
  await assert.rejects(run({ status: 503, body: "oops" }), (e) => e.code === "unavailable");
  await assert.rejects(run({ status: 400, body: { error: { message: "bad thing" } } }), (e) => e.code === "rejected" && /bad thing/.test(e.message));

  const timeout = Object.assign(new Error("aborted"), { name: "TimeoutError" });
  await assert.rejects(run(timeout), (e) => e.code === "timeout" && e.status === 504);
  await assert.rejects(run(new TypeError("fetch failed")), (e) => e.code === "network" && /Could not reach OpenAI/.test(e.message));
  await assert.rejects(run({ body: "<html>not json</html>" }), (e) => e.code === "bad_reply");
});

test("anthropic and gemini errors name the right provider", async () => {
  for (const [provider, label] of [["anthropic", "Claude"], ["gemini", "Gemini"]]) {
    await assert.rejects(
      P.callProvider({ provider, settings: {}, apiKey: "k", payload, fetchImpl: mockFetch({ status: 403, body: {} }) }),
      (e) => e.message.startsWith(`${label} rejected the API key`)
    );
  }
});

// --- Test connection ---

test("testConnection lists models for each provider", async () => {
  const cases = [
    ["openai", { data: [{ id: "gpt-4o" }, { id: "gpt-5" }] }, ["gpt-4o", "gpt-5"], "https://api.openai.com/v1/models"],
    ["anthropic", { data: [{ id: "claude-sonnet-5-5" }] }, ["claude-sonnet-5-5"], "https://api.anthropic.com/v1/models?limit=100"],
    ["gemini", { models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/embed", supportedGenerationMethods: ["embedContent"] }] }, ["gemini-2.5-flash"], "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200"],
    ["custom", { data: [{ id: "llama3" }] }, ["llama3"], "https://x.test/v1/models"]
  ];
  for (const [provider, reply, expected, url] of cases) {
    const f = mockFetch({ body: reply });
    const models = await P.testConnection({ provider, settings: { baseUrl: "https://x.test/v1" }, apiKey: "k", fetchImpl: f });
    assert.deepEqual(models, expected, provider);
    assert.equal(f.calls[0].url, url);
    assert.equal(f.calls[0].init.method, "GET");
  }
});

test("testConnection reports a bad key", async () => {
  await assert.rejects(
    P.testConnection({ provider: "openai", settings: {}, apiKey: "bad", fetchImpl: mockFetch({ status: 401, body: {} }) }),
    (e) => e.code === "bad_key"
  );
});
