import { ProviderConfig } from "../config/settingsManager";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ChatContentPart[] | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly title?: string,
    readonly detail?: string,
    readonly suggestion?: string
  ) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

export function parseToolCallFallback(content: string): ToolCall[] {
  const candidates = [content.trim()];
  for (const match of content.matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/gi)) {
    candidates.push(match[1].trim());
  }
  for (const match of content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    candidates.push(match[1].trim());
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const calls = Array.isArray(parsed.tool_calls)
        ? parsed.tool_calls
        : [parsed.tool_call ?? parsed];
      const normalized = calls.flatMap((entry, index): ToolCall[] => {
        if (!entry || typeof entry !== "object") {
          return [];
        }
        const call = entry as Record<string, unknown>;
        const fn = (call.function && typeof call.function === "object"
          ? call.function
          : call) as Record<string, unknown>;
        const name = fn.name ?? call.name;
        const args = fn.arguments ?? call.arguments ?? call.parameters ?? {};
        if (typeof name !== "string") {
          return [];
        }
        return [{
          id: typeof call.id === "string" ? call.id : `fallback-${Date.now()}-${index}`,
          type: "function",
          function: {
            name,
            arguments: typeof args === "string" ? args : JSON.stringify(args)
          }
        }];
      });
      if (normalized.length > 0) {
        return normalized;
      }
    } catch {
      continue;
    }
  }
  return [];
}

export class LlmClient {
  constructor(private readonly config: ProviderConfig) {}

  async chat(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    signal?: AbortSignal,
    onDelta?: (content: string) => void,
    modelOverride?: string
  ): Promise<ChatMessage> {
    if (this.config.provider !== "ollama" && !this.config.apiKey) {
      throw new Error(
        "No API key configured. Run NoshahiDevs - Configure AI Provider."
      );
    }

    if (this.config.provider === "anthropic") {
      return this.chatAnthropic(messages, tools, signal, modelOverride);
    }

    const baseUrl = this.config.baseUrl.replace(/\/+$/, "");
    const url = this.config.provider === "ollama"
      ? `${baseUrl}/v1/chat/completions`
      : `${baseUrl}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.config.apiKey) {
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    }
    if (this.config.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://github.com/noshahi-devs/noshahidevs-ai-coding-agent";
      headers["X-Title"] = "NoshahiDevs AI Coding Agent";
    }

    const requestController = new AbortController();
    const abortRequest = (): void => requestController.abort();
    if (signal?.aborted) {
      abortRequest();
    } else {
      signal?.addEventListener("abort", abortRequest, { once: true });
    }
    const timeout = setTimeout(abortRequest, 30000);
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers,
        signal: requestController.signal,
        body: JSON.stringify({
          model: modelOverride || this.config.model,
          messages,
          tools,
          tool_choice: tools.length > 0 ? "auto" : "none",
          temperature: 0.2,
          stream: true
        })
      });
    } catch (error) {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortRequest);
      if (this.config.provider !== "ollama") throw error;
      if (signal?.aborted) throw new Error("Generation stopped.");
      const message = requestController.signal.aborted
        ? "Connection timed out while waiting for Ollama."
        : "Could not connect to Ollama. Check that Ollama is running and the Base URL is correct.";
      throw new ProviderRequestError(
        message,
        "Ollama connection failed",
        error instanceof Error ? error.message : String(error),
        "Start Ollama or correct the Base URL in Settings, then use Test Connection."
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      signal?.removeEventListener("abort", abortRequest);
      const body = await response.text();
      if (this.config.provider === "ollama") {
        let providerMessage = body;
        try {
          const payload = JSON.parse(body) as { error?: string | { message?: string } };
          providerMessage = typeof payload.error === "string"
            ? payload.error
            : payload.error?.message ?? body;
        } catch {
          // Keep the original response body when Ollama does not return JSON.
        }
        throw new ProviderRequestError(
          `Ollama returned HTTP ${response.status}.`,
          "Ollama request failed",
          providerMessage,
          response.status === 404
            ? "Check that the Ollama Base URL is correct and that the selected model is available."
            : "Check the Ollama server logs and try the request again."
        );
      }
      if (response.status === 413) {
        let providerMessage = body;
        try {
          const payload = JSON.parse(body) as { error?: { message?: string } };
          providerMessage = payload.error?.message ?? body;
        } catch {
          // Keep the original response body when the provider does not return JSON.
        }
        const tokenCounts = providerMessage.match(/Limit\s+([\d,]+),\s*Requested\s+([\d,]+)/i);
        const limit = tokenCounts?.[1].replace(/,$/, "");
        const requested = tokenCounts?.[2].replace(/,$/, "");
        const detail = tokenCounts
          ? `This request needs ${requested} tokens, but the selected model currently allows ${limit} tokens per minute.`
          : "The request exceeds the selected model's current size limit.";
        throw new ProviderRequestError(
          "Request too large for the selected model.",
          "Request too large",
          detail,
          "Remove attached images or files, shorten your message, or switch to a model with a higher limit, then try again."
        );
      }
      if (response.status === 429) {
        let providerMessage = body;
        try {
          const payload = JSON.parse(body) as { error?: { message?: string } };
          providerMessage = payload.error?.message ?? body;
        } catch {
          // Keep the original response body when the provider does not return JSON.
        }
        const tokenUsage = providerMessage.match(
          /Limit\s+([\d,]+),\s*Used\s+([\d,]+),\s*Requested\s+([\d,]+)/i
        );
        const limit = tokenUsage?.[1].replace(/,$/, "");
        const used = tokenUsage?.[2].replace(/,$/, "");
        const requested = tokenUsage?.[3].replace(/,$/, "");
        const retryDelay = providerMessage.match(
          /try again in\s+([\d.]+)\s*(ms|milliseconds?|s|sec|seconds?|m|min|minutes?)/i
        );
        let retrySeconds: number | undefined;
        if (retryDelay) {
          const amount = Number(retryDelay[1]);
          const unit = retryDelay[2].toLowerCase();
          retrySeconds = unit.startsWith("ms")
            ? Math.ceil(amount / 1000)
            : unit.startsWith("m")
              ? Math.ceil(amount * 60)
              : Math.ceil(amount);
        }
        const detail = tokenUsage
          ? `You've reached this model's limit of ${limit} tokens per minute. ${used} tokens have already been used, and this request needs ${requested} more.`
          : "The provider is temporarily limiting requests for this model.";
        const suggestion = retrySeconds
          ? `Please try again in about ${retrySeconds} second${retrySeconds === 1 ? "" : "s"}, or switch to a model with a higher limit.`
          : "Please try again shortly, or switch to a model with a higher limit.";
        throw new ProviderRequestError(
          "The model's rate limit has been reached.",
          "Rate limit reached",
          detail,
          suggestion
        );
      }
      if (
        this.config.provider === "groq" &&
        response.status === 404 &&
        body.includes("model_not_found")
      ) {
        throw new Error(
          `Groq does not provide access to model "${this.config.model}" for this API key. Run NoshahiDevs - Configure AI Provider to select a model currently available to your key.`
        );
      }
      throw new Error(`Provider request failed (${response.status}): ${body}`);
    }

    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      try {
        return await this.readStream(response, onDelta, tools.length > 0);
      } finally {
        signal?.removeEventListener("abort", abortRequest);
      }
    }
    signal?.removeEventListener("abort", abortRequest);

    const payload = await response.json() as {
      error?: { message?: string };
      choices?: Array<{ message?: ChatMessage }>;
    };
    if (payload.error?.message) {
      throw new Error(payload.error.message);
    }
    const message = payload.choices?.[0]?.message;
    if (!message) {
      throw new Error("The provider returned an empty response.");
    }
    const content = typeof message.content === "string" ? message.content : "";
    const fallbackCalls = message.tool_calls?.length || tools.length === 0
      ? []
      : parseToolCallFallback(content);
    return fallbackCalls.length > 0
      ? { ...message, content: null, tool_calls: fallbackCalls }
      : message;
  }

  private async chatAnthropic(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    signal?: AbortSignal,
    modelOverride?: string
  ): Promise<ChatMessage> {
    const system = messages
      .filter((message) => message.role === "system")
      .map((message) => typeof message.content === "string" ? message.content : "")
      .filter(Boolean)
      .join("\n\n");
    const anthropicMessages = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        content: Array.isArray(message.content)
          ? message.content.map((part) => {
              if (part.type === "text") return { type: "text", text: part.text };
              const match = /^data:(image\/[^;]+);base64,(.+)$/.exec(part.image_url.url);
              return match
                ? {
                    type: "image",
                    source: { type: "base64", media_type: match[1], data: match[2] }
                  }
                : { type: "text", text: "[Image unavailable]" };
            })
          : [{ type: "text", text: message.content ?? "" }]
      }));
    const requestController = new AbortController();
    const abortRequest = (): void => requestController.abort();
    if (signal?.aborted) requestController.abort();
    else signal?.addEventListener("abort", abortRequest, { once: true });
    const timeout = setTimeout(abortRequest, 30000);
    try {
      const response = await fetch(`${this.config.baseUrl.replace(/\/+$/, "")}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.config.apiKey,
          "anthropic-version": "2023-06-01"
        },
        signal: requestController.signal,
        body: JSON.stringify({
          model: modelOverride || this.config.model,
          max_tokens: 4096,
          ...(system ? { system } : {}),
          messages: anthropicMessages,
          ...(tools.length
            ? {
                tools: tools.map((tool) => ({
                  name: tool.function.name,
                  description: tool.function.description,
                  input_schema: tool.function.parameters
                }))
              }
            : {})
        })
      });
      if (!response.ok) {
        throw new Error(`Anthropic request failed (${response.status}): ${await response.text()}`);
      }
      const payload = await response.json() as {
        content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: unknown }>;
      };
      const text = payload.content
        ?.filter((part) => part.type === "text")
        .map((part) => part.text ?? "")
        .join("") ?? "";
      const toolCalls = payload.content
        ?.filter((part) => part.type === "tool_use")
        .map((part): ToolCall => ({
          id: part.id ?? `anthropic-${Date.now()}`,
          type: "function",
          function: {
            name: part.name ?? "",
            arguments: JSON.stringify(part.input ?? {})
          }
        })) ?? [];
      return {
        role: "assistant",
        content: toolCalls.length ? null : text || null,
        tool_calls: toolCalls.length ? toolCalls : undefined
      };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortRequest);
    }
  }

  private async readStream(
    response: Response,
    onDelta?: (content: string) => void,
    allowToolCalls = true
  ): Promise<ChatMessage> {
    if (!response.body) {
      throw new Error("The provider returned an empty streaming response.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const toolCalls = new Map<number, ToolCall>();
    let content = "";
    let pendingContent = "";
    let streamPlainText = false;
    let buffer = "";

    const consumeLine = (line: string): void => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") return;
      let chunk: {
        error?: { message?: string };
        choices?: Array<{
          delta?: {
            content?: string | null;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              type?: "function";
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      try {
        chunk = JSON.parse(data) as typeof chunk;
      } catch (error) {
        throw new Error(`Could not parse a streamed provider response: ${String(error)}`);
      }
      if (chunk.error?.message) {
        throw new Error(chunk.error.message);
      }

      const delta = chunk.choices?.[0]?.delta;
      if (typeof delta?.content === "string" && delta.content) {
        content += delta.content;
        if (streamPlainText) {
          onDelta?.(delta.content);
        } else {
          pendingContent += delta.content;
          const trimmed = pendingContent.trimStart();
          const structuredPrefix = trimmed === "" ||
            trimmed.startsWith("{") ||
            trimmed.startsWith("<tool_call") ||
            trimmed.startsWith("```");
          if (!structuredPrefix) {
            streamPlainText = true;
            onDelta?.(pendingContent);
            pendingContent = "";
          } else if (parseToolCallFallback(pendingContent).length === 0) {
            const completeStructuredText =
              (trimmed.startsWith("{") && /}\s*$/.test(trimmed)) ||
              (trimmed.startsWith("<tool_call") && /<\/tool_call>\s*$/i.test(trimmed)) ||
              (trimmed.startsWith("```") && /```\s*$/.test(trimmed));
            if (completeStructuredText) {
              streamPlainText = true;
              onDelta?.(pendingContent);
              pendingContent = "";
            }
          }
        }
      }
      for (const fragment of delta?.tool_calls ?? []) {
        const index = fragment.index ?? 0;
        const existing = toolCalls.get(index) ?? {
          id: fragment.id ?? `stream-${index}-${Date.now()}`,
          type: "function" as const,
          function: { name: "", arguments: "" }
        };
        if (fragment.id) existing.id = fragment.id;
        if (fragment.function?.name) existing.function.name += fragment.function.name;
        if (fragment.function?.arguments) existing.function.arguments += fragment.function.arguments;
        toolCalls.set(index, existing);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
      if (done) break;
    }
    if (buffer.trim()) consumeLine(buffer);
    const streamedCalls = [...toolCalls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => call);
    const detectedFallbackCalls = streamedCalls.length > 0
      ? []
      : parseToolCallFallback(content);
    const fallbackCalls = allowToolCalls ? detectedFallbackCalls : [];
    if (pendingContent && detectedFallbackCalls.length === 0 && streamedCalls.length === 0) {
      onDelta?.(pendingContent);
    }
    return {
      role: "assistant",
      content: fallbackCalls.length > 0 ? null : content || null,
      tool_calls: streamedCalls.length > 0 ? streamedCalls : fallbackCalls
    };
  }
}
