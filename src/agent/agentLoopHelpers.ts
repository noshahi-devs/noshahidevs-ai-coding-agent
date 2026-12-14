import { ToolCall } from "./llmClient";

export function getToolCallFingerprint(toolCall: ToolCall): string {
  let normalizedArguments = toolCall.function.arguments.trim();
  try {
    normalizedArguments = JSON.stringify(JSON.parse(normalizedArguments));
  } catch {
    // Keep invalid arguments deterministic so repeated malformed calls are still blocked.
  }
  return `${toolCall.function.name}:${normalizedArguments}`;
}

export function markToolCallSeen(seen: Set<string>, toolCall: ToolCall): boolean {
  const fingerprint = getToolCallFingerprint(toolCall);
  if (seen.has(fingerprint)) return true;
  seen.add(fingerprint);
  return false;
}

export function formatToolResultForModel(result: string, limit = 8000): string {
  if (result.length <= limit) return result;
  return `${result.slice(0, limit)}\n... tool result truncated to ${limit} characters`;
}
