import assert from "node:assert/strict";
import test from "node:test";
import { toolRegistry } from "../tools/toolRegistry";
import { parseGroqModelIds } from "../config/groqModels";
import { truncateInspectionPayload, validateInspectionUrl } from "../tools/inspectWebpage";
import { assertReadOnlySql, formatSchemaSummary } from "../tools/dbSchemaTool";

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
    "inspect_webpage",
    "inspect_db_schema",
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

test("webpage inspection validates URLs and truncates payload output", () => {
  assert.equal(validateInspectionUrl("http://localhost:3000"), "http://localhost:3000/");
  assert.throws(() => validateInspectionUrl("file:///C:/temp/page.html"), /only allows HTTP/);
  assert.throws(() => validateInspectionUrl("https://user:pass@example.com"), /credentials/);
  const payload = truncateInspectionPayload({
    url: "http://localhost:3000",
    title: "Test",
    domSummary: "x".repeat(13000),
    consoleErrors: ["e".repeat(1500)],
    failedRequests: ["f".repeat(1500)]
  }, 100);
  assert.equal(payload.domSummary.length, 100);
  assert.equal(payload.consoleErrors[0].length, 1000);
  assert.equal(payload.failedRequests[0].length, 1000);
});

test("database schema formatting and read-only guard enforce safe SQL", () => {
  assert.doesNotThrow(() => assertReadOnlySql("SELECT id, name FROM users"));
  assert.doesNotThrow(() => assertReadOnlySql("WITH active AS (SELECT * FROM users) SELECT * FROM active"));
  assert.throws(() => assertReadOnlySql("DELETE FROM users"), /read-only|Read-only/i);
  assert.throws(() => assertReadOnlySql("ALTER TABLE users ADD age int"), /read-only|Read-only/i);
  assert.match(formatSchemaSummary([{ table: "users", columns: [{ name: "id" }] }]), /"table": "users"/);
});
