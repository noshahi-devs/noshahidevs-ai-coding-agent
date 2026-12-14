import assert from "node:assert/strict";
import test from "node:test";
import { toolRegistry } from "../tools/toolRegistry";
import { parseGroqModelIds } from "../config/groqModels";

test("tool registry exposes the required agent tools", () => {
  const names = new Set(
    toolRegistry.map((tool) => tool.function.name)
  );
  for (const name of [
    "list_files",
    "read_file",
    "search_files",
    "web_search",
    "fetch_url",
    "write_file",
    "edit_file",
    "delete_file",
    "preview_edit",
    "get_diagnostics",
    "run_command",
    "run_terminal"
  ]) {
    assert.ok(names.has(name), `missing tool: ${name}`);
  }
});

test("Groq model parsing returns active models exposed to the API key", () => {
  assert.deepEqual(
    parseGroqModelIds({
      data: [
        { id: "llama-3.1-8b-instant", active: true },
        { id: "unavailable-model", active: false },
        { id: "openai/gpt-oss-20b" }
      ]
    }),
    ["llama-3.1-8b-instant", "openai/gpt-oss-20b"]
  );
  assert.deepEqual(parseGroqModelIds({ data: "invalid" }), []);
});

test("tool parameters include required edit fields", () => {
  const previewEdit = toolRegistry.find(
    (tool) => tool.function.name === "preview_edit"
  );
  assert.ok(previewEdit);
  assert.deepEqual(
    (previewEdit.function.parameters as { required: string[] }).required,
    ["path", "content"]
  );
});
