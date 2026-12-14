import assert from "node:assert/strict";
import test from "node:test";
import { defaultOllamaBaseUrl, normalizeOllamaBaseUrl, testOllamaConnection } from "../config/ollama";

test("Ollama Base URLs are normalized to the server root", () => {
  assert.equal(normalizeOllamaBaseUrl("  http://localhost:11434///  "), "http://localhost:11434");
  assert.equal(normalizeOllamaBaseUrl("http://localhost:11434/api"), "http://localhost:11434");
  assert.equal(normalizeOllamaBaseUrl("http://localhost:11434/api/chat/"), "http://localhost:11434");
  assert.equal(normalizeOllamaBaseUrl("http://localhost:11434/v1/chat/completions"), "http://localhost:11434");
  assert.equal(normalizeOllamaBaseUrl("http://localhost:11434/v1"), "http://localhost:11434");
  assert.equal(normalizeOllamaBaseUrl(""), defaultOllamaBaseUrl);
});

test("Ollama Base URL rejects unsupported protocols", () => {
  assert.throws(() => normalizeOllamaBaseUrl("file:///tmp/ollama"), /must use HTTP or HTTPS/);
  assert.throws(() => normalizeOllamaBaseUrl("localhost:11434"), /must use HTTP or HTTPS/);
});

test("Ollama connection test reports available model count", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ models: [{ name: "model-a" }, { name: "model-b" }] }), {
      headers: { "Content-Type": "application/json" }
    });
  };
  try {
    assert.equal(await testOllamaConnection("http://localhost:11434/v1"), 2);
    assert.equal(requestedUrl, "http://localhost:11434/api/tags");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Ollama connection test reports HTTP and refused-connection errors", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("missing", { status: 404 });
    await assert.rejects(
      testOllamaConnection("http://localhost:11434"),
      /Ollama returned HTTP 404 from \/api\/tags/
    );

    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    await assert.rejects(
      testOllamaConnection("http://localhost:11434"),
      /Connection refused — is Ollama running\?/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
