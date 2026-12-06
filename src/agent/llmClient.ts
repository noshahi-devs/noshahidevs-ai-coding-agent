import { ProviderConfig } from "../config/settingsManager";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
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

export class LlmClient {
  constructor(private readonly config: ProviderConfig) {}

  async chat(
    messages: ChatMessage[],
    tools: ToolDefinition[]
  ): Promise<ChatMessage> {
    if (this.config.provider !== "ollama" && !this.config.apiKey) {
      throw new Error(
        "No API key configured. Run NoshahiDevs: Configure AI Provider."
      );
    }

    const url = `${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.config.apiKey) {
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    }
    if (this.config.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://github.com/noshahi-devs/noshahidevs-ai-coding-agent";
      headers["X-Title"] = "NoshahiDevs AI Coding Agent";
    }

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.config.model,
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.2
      })
    });

    if (!response.ok) {
      const body = await response.text();
      if (
        this.config.provider === "groq" &&
        response.status === 404 &&
        body.includes("model_not_found")
      ) {
        throw new Error(
          `Groq does not provide access to model "${this.config.model}" for this API key. Run NoshahiDevs: Configure AI Provider to select a model currently available to your key.`
        );
      }
      throw new Error(`Provider request failed (${response.status}): ${body}`);
    }

    const payload = await response.json() as {
      choices?: Array<{ message?: ChatMessage }>;
      error?: { message?: string };
    };
    if (payload.error?.message) {
      throw new Error(payload.error.message);
    }
    const message = payload.choices?.[0]?.message;
    if (!message) {
      throw new Error("The provider returned an empty response.");
    }
    return message;
  }
}
