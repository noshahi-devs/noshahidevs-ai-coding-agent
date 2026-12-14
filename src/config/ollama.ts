export const defaultOllamaBaseUrl = "http://localhost:11434";

export function normalizeOllamaBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return defaultOllamaBaseUrl;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid Ollama URL, such as http://localhost:11434.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Ollama URL must use HTTP or HTTPS.");
  }

  url.search = "";
  url.hash = "";
  url.pathname = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/(?:v1\/chat\/completions|chat\/completions|api\/chat|api\/tags|api\/version|api|v1)$/i, "")
    .replace(/\/+$/, "");
  return url.toString().replace(/\/+$/, "");
}

export async function testOllamaConnection(
  baseUrl: string,
  timeoutMs = 5000
): Promise<number> {
  const normalizedUrl = normalizeOllamaBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${normalizedUrl}/api/tags`, {
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Ollama returned HTTP ${response.status} from /api/tags.`);
    }

    const payload = await response.json() as { models?: unknown };
    if (!Array.isArray(payload.models)) {
      throw new Error("Ollama returned an invalid model list from /api/tags.");
    }
    return payload.models.length;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Ollama returned ")) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new Error("Connection timed out — is Ollama running and reachable?");
    }
    const cause = error && typeof error === "object" && "cause" in error
      ? error.cause
      : undefined;
    const code = cause && typeof cause === "object" && "code" in cause
      ? cause.code
      : undefined;
    if (
      code === "ECONNREFUSED" ||
      error instanceof TypeError ||
      (error instanceof Error && /ECONNREFUSED|fetch failed|network/i.test(error.message))
    ) {
      throw new Error("Connection refused — is Ollama running?");
    }
    throw new Error(error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timeout);
  }
}
