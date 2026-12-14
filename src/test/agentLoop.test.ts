import assert from "node:assert/strict";
import test from "node:test";
import { formatToolResultForModel, markToolCallSeen } from "../agent/agentLoopHelpers";
import { ToolCall } from "../agent/llmClient";

function toolCall(name: string, args: string): ToolCall {
  return {
    id: "call-test",
    type: "function",
    function: { name, arguments: args }
  };
}

test("duplicate tool calls with equivalent JSON arguments are detected", () => {
  const seen = new Set<string>();
  assert.equal(markToolCallSeen(seen, toolCall("search_files", '{"query":"youtube shorts"}')), false);
  assert.equal(markToolCallSeen(seen, toolCall("search_files", '{ "query": "youtube shorts" }')), true);
  assert.equal(markToolCallSeen(seen, toolCall("search_files", '{"query":"youtube"}')), false);
  assert.equal(markToolCallSeen(seen, toolCall("read_file", '{"query":"youtube shorts"}')), false);
});

test("tool results sent back to the model are bounded", () => {
  assert.equal(formatToolResultForModel("small result"), "small result");
  const formatted = formatToolResultForModel("x".repeat(12), 8);
  assert.equal(formatted, "xxxxxxxx\n... tool result truncated to 8 characters");
});
