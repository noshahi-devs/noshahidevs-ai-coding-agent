import assert from "node:assert/strict";
import test from "node:test";
import { LlmClient, parseToolCallFallback, ProviderRequestError } from "../agent/llmClient";

test("tool-call fallback parses Ollama tool_call blocks with JSON arguments", () => {
  const calls = parseToolCallFallback(
    '<tool_call>{"name":"read_file","arguments":{"path":"src/main.ts"}}</tool_call>'
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].function.name, "read_file");
  assert.deepEqual(JSON.parse(calls[0].function.arguments), { path: "src/main.ts" });
});

test("tool-call fallback parses fenced function-call JSON", () => {
  const calls = parseToolCallFallback(
    '```json\n{"tool_calls":[{"id":"call-1","function":{"name":"run_command","arguments":"{\\"command\\":\\"npm test\\"}"}}]}\n```'
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].function.name, "run_command");
  assert.deepEqual(JSON.parse(calls[0].function.arguments), { command: "npm test" });
});

test("tool-call fallback ignores plain prose and malformed JSON", () => {
  assert.deepEqual(parseToolCallFallback("I will inspect the project first."), []);
  assert.deepEqual(parseToolCallFallback('<tool_call>{"name":</tool_call>'), []);
});

test("streaming responses preserve tool calls and publish text deltas", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestBody: { tool_choice?: string } | undefined;
  const chunks = [
    { choices: [{ delta: { content: "Inspecting " } }] },
    { choices: [{ delta: { content: "the workspace." } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "call-1", type: "function", function: { name: "read_file", arguments: "{\"path\":" } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "\"src/main.ts\"}" } }] } }] }
  ];
  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input);
    requestBody = JSON.parse(String(init?.body ?? "{}")) as { tool_choice?: string };
    return new Response(
    `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } }
    );
  };
  try {
    const deltas: string[] = [];
    const client = new LlmClient({
      provider: "ollama",
      model: "qwen2.5-coder:1.5b",
      baseUrl: "http://localhost:11434",
      apiKey: "",
      autoApproveReads: true
    });
    const response = await client.chat(
      [{ role: "user", content: "inspect" }],
      [],
      undefined,
      (delta) => deltas.push(delta)
    );
    assert.equal(requestedUrl, "http://localhost:11434/v1/chat/completions");
    assert.equal(requestBody?.tool_choice, "none");
    assert.equal(deltas.join(""), "Inspecting the workspace.");
    assert.equal(response.tool_calls?.[0].function.name, "read_file");
    assert.deepEqual(
      JSON.parse(response.tool_calls?.[0].function.arguments ?? "{}"),
      { path: "src/main.ts" }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fallback tool-call JSON is not emitted as assistant text", async () => {
  const originalFetch = globalThis.fetch;
  const text = '<tool_call>{"name":"search_files","arguments":{"query":"youtube shorts"}}</tool_call>';
  const chunks = [
    { choices: [{ delta: { content: text.slice(0, 30) } }] },
    { choices: [{ delta: { content: text.slice(30) } }] }
  ];
  globalThis.fetch = async () => new Response(
    `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } }
  );
  try {
    const deltas: string[] = [];
    const client = new LlmClient({
      provider: "ollama",
      model: "qwen2.5-coder:1.5b",
      baseUrl: "http://localhost:11434",
      apiKey: "",
      autoApproveReads: true
    });
    const response = await client.chat(
      [{ role: "user", content: "search" }],
      [{ type: "function", function: { name: "search_files", description: "Search", parameters: {} } }],
      undefined,
      (delta) => deltas.push(delta)
    );
    assert.equal(response.content, null);
    assert.equal(response.tool_calls?.[0].function.name, "search_files");
    assert.deepEqual(deltas, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("tool-call fallback clears raw JSON content from the assistant message", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{
      message: {
        role: "assistant",
        content: '{"name":"read_file","arguments":{"path":"README.md"}}'
      }
    }]
  }), { headers: { "Content-Type": "application/json" } });
  try {
    const client = new LlmClient({
      provider: "ollama",
      model: "qwen2.5-coder:1.5b",
      baseUrl: "http://localhost:11434",
      apiKey: "",
      autoApproveReads: true
    });
    const response = await client.chat(
      [{ role: "user", content: "read readme" }],
      [{ type: "function", function: { name: "read_file", description: "Read", parameters: {} } }]
    );
    assert.equal(response.content, null);
    assert.equal(response.tool_calls?.[0].function.name, "read_file");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Ollama connection failures are returned as actionable provider errors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  try {
    const client = new LlmClient({
      provider: "ollama",
      model: "qwen2.5-coder:1.5b",
      baseUrl: "http://localhost:11434",
      apiKey: "",
      autoApproveReads: true
    });
    await assert.rejects(
      client.chat([{ role: "user", content: "inspect" }], []),
      (error: unknown) => {
        assert.ok(error instanceof ProviderRequestError);
        assert.equal(error.title, "Ollama connection failed");
        assert.match(error.message, /Could not connect to Ollama/);
        assert.match(error.suggestion ?? "", /Test Connection/);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("413 provider errors explain token limits and how to reduce the request", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      error: {
        message: "Limit 2,000, Requested 18,046, please reduce your message size.",
        code: "rate_limit_exceeded"
      }
    }),
    { status: 413, headers: { "Content-Type": "application/json" } }
  );
  try {
    const client = new LlmClient({
      provider: "groq",
      model: "openai/gpt-oss-safeguard-20b",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "test-key",
      autoApproveReads: true
    });
    await assert.rejects(
      client.chat([{ role: "user", content: "help" }], []),
      (error: unknown) => {
        assert.ok(error instanceof ProviderRequestError);
        assert.equal(error.message, "Request too large for the selected model.");
        assert.equal(error.title, "Request too large");
        assert.match(error.detail ?? "", /18,046 tokens.*2,000 tokens per minute/);
        assert.match(error.suggestion ?? "", /Remove attached images or files/);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("429 rate-limit errors show token usage and a human-readable retry delay", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      error: {
        message: "Rate limit reached. Limit 2,000, Used 615, Requested 1,687. Please try again in 9.06s.",
        code: "rate_limit_exceeded"
      }
    }),
    { status: 429, headers: { "Content-Type": "application/json" } }
  );
  try {
    const client = new LlmClient({
      provider: "groq",
      model: "openai/gpt-oss-safeguard-20b",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "test-key",
      autoApproveReads: true
    });
    await assert.rejects(
      client.chat([{ role: "user", content: "help" }], []),
      (error: unknown) => {
        assert.ok(error instanceof ProviderRequestError);
        assert.equal(error.title, "Rate limit reached");
        assert.match(error.detail ?? "", /limit of 2,000 tokens per minute.*615 tokens.*1,687 more/);
        assert.equal(
          error.suggestion,
          "Please try again in about 10 seconds, or switch to a model with a higher limit."
        );
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
