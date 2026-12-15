import * as vscode from "vscode";
import { parseGroqModelIds } from "./groqModels";
import { defaultOllamaBaseUrl, normalizeOllamaBaseUrl, testOllamaConnection } from "./ollama";

export type ProviderName = "gemini" | "groq" | "openrouter" | "ollama" | "openai" | "anthropic";

export interface ProviderConfig {
  provider: ProviderName;
  model: string;
  baseUrl: string;
  apiKey: string;
  autoApproveReads: boolean;
  codingModel?: string;
  visionModel?: string;
  reasoningModel?: string;
}

export const providerDefaults: Record<ProviderName, { baseUrl: string; model: string }> = {
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    model: "gemini-2.5-flash"
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.1-8b-instant"
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    model: "deepseek/deepseek-chat-v3-0324:free"
  },
  ollama: {
    baseUrl: defaultOllamaBaseUrl,
    model: "qwen2.5-coder:1.5b"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini"
  },
  anthropic: {
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-sonnet-4-20250514"
  }
};

export class SettingsManager {
  constructor(
    private readonly secrets: vscode.SecretStorage,
    private readonly state?: vscode.Memento
  ) {}

  async getConfig(): Promise<ProviderConfig> {
    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const provider = configuration.get<ProviderName>("provider", "ollama");
    const defaults = providerDefaults[provider];
    const providerModels = configuration.get<Partial<Record<ProviderName, string>>>(
      "providerModels",
      {}
    );
    const model =
      providerModels[provider]?.trim() ||
      configuration.get<string>("model", "").trim() ||
      defaults.model;
    const providerBaseUrls = configuration.get<Partial<Record<ProviderName, string>>>(
      "providerBaseUrls",
      {}
    );
    const savedOllamaBaseUrl = this.state?.get<string>("noshahidevs.ollamaBaseUrl");
    const configuredBaseUrl = providerBaseUrls[provider]?.trim() ||
      (provider === "ollama" && savedOllamaBaseUrl
        ? savedOllamaBaseUrl
        : configuration.get<string>("baseUrl", "").trim());
    const apiKey = (await this.secrets.get(`noshahidevs.apiKey.${provider}`)) ?? "";
    const routing = configuration.get<{
      codingModel?: string;
      visionModel?: string;
      reasoningModel?: string;
    }>("routing", {});

    return {
      provider,
      model,
      baseUrl: provider === "ollama"
        ? normalizeOllamaBaseUrl(configuredBaseUrl || defaults.baseUrl)
        : configuredBaseUrl || defaults.baseUrl,
      apiKey,
      autoApproveReads: configuration.get<boolean>("autoApproveReads", true),
      codingModel: routing.codingModel?.trim() || model,
      visionModel: routing.visionModel?.trim() || model,
      reasoningModel: routing.reasoningModel?.trim() || model
    };
  }

  async getWebSettings(
    requestedProvider?: ProviderName
  ): Promise<{ provider: ProviderName; model: string; ollamaBaseUrl: string; apiKeyConfigured: boolean; routing: { codingModel: string; visionModel: string; reasoningModel: string } }> {
    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const activeProvider = configuration.get<ProviderName>("provider", "ollama");
    const provider = requestedProvider ?? activeProvider;
    const providerModels = configuration.get<Partial<Record<ProviderName, string>>>("providerModels", {});
    const savedOllamaBaseUrl = this.state?.get<string>("noshahidevs.ollamaBaseUrl");
    const providerBaseUrls = configuration.get<Partial<Record<ProviderName, string>>>("providerBaseUrls", {});
    const legacyBaseUrl = configuration.get<string>("baseUrl", "").trim();
    const routing = configuration.get<{ codingModel?: string; visionModel?: string; reasoningModel?: string }>("routing", {});
    return {
      provider,
      model: providerModels[provider]?.trim() ||
        (provider === activeProvider ? configuration.get<string>("model", "").trim() : "") ||
        providerDefaults[provider].model,
      ollamaBaseUrl: normalizeOllamaBaseUrl(
        savedOllamaBaseUrl ||
        providerBaseUrls.ollama ||
        (provider === "ollama" ? legacyBaseUrl : "") ||
        providerDefaults.ollama.baseUrl
      ),
      apiKeyConfigured: provider !== "ollama" &&
        Boolean(await this.secrets.get(`noshahidevs.apiKey.${provider}`)),
      routing: {
        codingModel: routing.codingModel?.trim() ?? "",
        visionModel: routing.visionModel?.trim() ?? "",
        reasoningModel: routing.reasoningModel?.trim() ?? ""
      }
    };
  }

  async saveWebSettings(
    provider: ProviderName,
    model: string,
    ollamaBaseUrl: string,
    routing: { codingModel?: string; visionModel?: string; reasoningModel?: string } = {}
  ): Promise<void> {
    if (!Object.prototype.hasOwnProperty.call(providerDefaults, provider)) {
      throw new Error("Select a supported AI provider.");
    }
    const normalizedModel = model.trim();
    if (!normalizedModel) {
      throw new Error("The model identifier cannot be empty.");
    }
    const normalizedOllamaUrl = normalizeOllamaBaseUrl(ollamaBaseUrl);
    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const currentProvider = configuration.get<ProviderName>("provider", "ollama");
    const providerModels = {
      ...configuration.get<Partial<Record<ProviderName, string>>>("providerModels", {}),
      [provider]: normalizedModel
    };
    const providerBaseUrls = {
      ...configuration.get<Partial<Record<ProviderName, string>>>("providerBaseUrls", {})
    };
    const legacyBaseUrl = configuration.get<string>("baseUrl", "").trim();

    if (!providerBaseUrls[currentProvider] && legacyBaseUrl) {
      providerBaseUrls[currentProvider] = currentProvider === "ollama"
        ? normalizeOllamaBaseUrl(legacyBaseUrl)
        : legacyBaseUrl;
    }
    providerBaseUrls.ollama = normalizedOllamaUrl;
    const activeBaseUrl = provider === "ollama"
      ? normalizedOllamaUrl
      : providerBaseUrls[provider] || providerDefaults[provider].baseUrl;

    await configuration.update("providerModels", providerModels, vscode.ConfigurationTarget.Global);
    await configuration.update("providerBaseUrls", providerBaseUrls, vscode.ConfigurationTarget.Global);
    await configuration.update("provider", provider, vscode.ConfigurationTarget.Global);
    await configuration.update("model", normalizedModel, vscode.ConfigurationTarget.Global);
    await configuration.update("baseUrl", activeBaseUrl, vscode.ConfigurationTarget.Global);
    await configuration.update("routing", {
      codingModel: routing.codingModel?.trim() ?? "",
      visionModel: routing.visionModel?.trim() ?? "",
      reasoningModel: routing.reasoningModel?.trim() ?? ""
    }, vscode.ConfigurationTarget.Global);
    await this.state?.update("noshahidevs.ollamaBaseUrl", normalizedOllamaUrl);
  }

  async testOllamaConnection(baseUrl: string): Promise<number> {
    return testOllamaConnection(baseUrl);
  }

  async saveApiKey(provider: ProviderName, apiKey: string): Promise<void> {
    if (provider === "ollama") return;
    const trimmed = apiKey.trim();
    if (!trimmed) throw new Error("API key cannot be empty.");
    await this.secrets.store(`noshahidevs.apiKey.${provider}`, trimmed);
  }

  async saveOllamaBaseUrl(baseUrl: string): Promise<string> {
    const normalized = normalizeOllamaBaseUrl(baseUrl);
    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const providerBaseUrls = {
      ...configuration.get<Partial<Record<ProviderName, string>>>("providerBaseUrls", {}),
      ollama: normalized
    };
    await configuration.update("providerBaseUrls", providerBaseUrls, vscode.ConfigurationTarget.Global);
    await this.state?.update("noshahidevs.ollamaBaseUrl", normalized);
    if (configuration.get<ProviderName>("provider", "ollama") === "ollama") {
      await configuration.update("baseUrl", normalized, vscode.ConfigurationTarget.Global);
    }
    return normalized;
  }

  async configureProvider(): Promise<void> {
    const provider = await vscode.window.showQuickPick(
      [
        { label: "Gemini", value: "gemini" as const },
        { label: "Groq", value: "groq" as const },
        { label: "OpenRouter", value: "openrouter" as const },
        { label: "OpenAI", value: "openai" as const },
        { label: "Anthropic", value: "anthropic" as const },
        { label: "Ollama", value: "ollama" as const }
      ],
      { placeHolder: "Choose an AI provider" }
    );
    if (!provider) {
      return;
    }

    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const currentProvider = configuration.get<ProviderName>("provider", "ollama");
    const currentModel =
      configuration.get<Partial<Record<ProviderName, string>>>("providerModels", {})[
        currentProvider
      ]?.trim() ||
      configuration.get<string>("model", "").trim() ||
      providerDefaults[currentProvider].model;
    const providerModels = {
      ...configuration.get<Partial<Record<ProviderName, string>>>("providerModels", {}),
      [currentProvider]: currentModel
    };
    const selectedProvider = provider.value;
    let model =
      providerModels[selectedProvider]?.trim() ||
      (selectedProvider === currentProvider
        ? currentModel
        : providerDefaults[selectedProvider].model);
    let apiKey = "";

    if (provider.value !== "ollama") {
      const secretKey = `noshahidevs.apiKey.${provider.value}`;
      const savedKey = await this.secrets.get(secretKey);

      if (savedKey) {
        const keyChoice = await vscode.window.showQuickPick(
          [
            { label: "Use saved API key", value: "saved" },
            { label: "Replace saved API key", value: "replace" }
          ],
          { placeHolder: `${provider.label} API key is already saved` }
        );
        if (!keyChoice) {
          return;
        }
        if (keyChoice.value === "saved") {
          apiKey = savedKey;
        } else {
          const enteredKey = await vscode.window.showInputBox({
            prompt: `Enter your new ${provider.label} API key`,
            password: true,
            ignoreFocusOut: true
          });
          if (!enteredKey) {
            return;
          }
          apiKey = enteredKey;
        }
      } else {
        const enteredKey = await vscode.window.showInputBox({
          prompt: `Enter your ${provider.label} API key`,
          password: true,
          ignoreFocusOut: true
        });
        if (!enteredKey) {
          return;
        }
        apiKey = enteredKey;
      }

      if (provider.value === "groq") {
        let models: string[];
        try {
          const response = await fetch(`${providerDefaults.groq.baseUrl}/models`, {
            headers: { Authorization: `Bearer ${apiKey}` }
          });
          if (!response.ok) {
            throw new Error(`Groq returned HTTP ${response.status}.`);
          }
          models = parseGroqModelIds(await response.json());
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not load models available to this Groq key. ${error instanceof Error ? error.message : String(error)}`
          );
          return;
        }

        if (models.length === 0) {
          void vscode.window.showErrorMessage(
            "Groq returned no active models for this key. Check the key and available models in your Groq account."
          );
          return;
        }

        const existingModelAvailable = models.includes(model);
        if (existingModelAvailable) {
          const modelChoice = await vscode.window.showQuickPick(
            [
              { label: `Keep current model: ${model}`, value: "keep" },
              { label: "Choose a different model", value: "change" }
            ],
            { placeHolder: "Your saved Groq model is available" }
          );
          if (!modelChoice) {
            return;
          }
          if (modelChoice.value === "change") {
            const selectedModel = await this.pickGroqModel(models);
            if (!selectedModel) {
              return;
            }
            model = selectedModel;
          }
        } else {
          const selectedModel = await this.pickGroqModel(models);
          if (!selectedModel) {
            return;
          }
          model = selectedModel;
        }
      }
    } else {
      await vscode.window.showInformationMessage(
        "Ollama selected. Ensure Ollama is running at http://localhost:11434."
      );
    }

    if (provider.value !== "groq") {
      const selectedModel = await vscode.window.showInputBox({
        prompt: `Model identifier for ${provider.label}`,
        value: model,
        ignoreFocusOut: true
      });
      if (selectedModel === undefined) {
        return;
      }
      if (selectedModel.trim()) {
        model = selectedModel.trim();
      }
    }

    providerModels[selectedProvider] = model;
    await configuration.update(
      "providerModels",
      providerModels,
      vscode.ConfigurationTarget.Global
    );
    if (provider.value !== "ollama") {
      await this.secrets.store(`noshahidevs.apiKey.${provider.value}`, apiKey);
    }
    await configuration.update(
      "provider",
      selectedProvider,
      vscode.ConfigurationTarget.Global
    );
    await configuration.update(
      "model",
      model,
      vscode.ConfigurationTarget.Global
    );
    const savedBaseUrls = {
      ...configuration.get<Partial<Record<ProviderName, string>>>("providerBaseUrls", {})
    };
    const currentBaseUrl = configuration.get<string>("baseUrl", "").trim();
    if (!savedBaseUrls[currentProvider] && currentBaseUrl) {
      savedBaseUrls[currentProvider] = currentProvider === "ollama"
        ? normalizeOllamaBaseUrl(currentBaseUrl)
        : currentBaseUrl;
    }
    const selectedBaseUrl = savedBaseUrls[selectedProvider] ||
      providerDefaults[selectedProvider].baseUrl;
    savedBaseUrls[selectedProvider] = selectedBaseUrl;
    await configuration.update("providerBaseUrls", savedBaseUrls, vscode.ConfigurationTarget.Global);
    await configuration.update("baseUrl", selectedBaseUrl, vscode.ConfigurationTarget.Global);
    if (selectedProvider === "ollama") {
      await this.state?.update(
        "noshahidevs.ollamaBaseUrl",
        normalizeOllamaBaseUrl(selectedBaseUrl)
      );
    }
  }

  async configureModel(): Promise<void> {
    const configuration = vscode.workspace.getConfiguration("noshahidevs");
    const provider = configuration.get<ProviderName>("provider", "ollama");
    const providerModels = configuration.get<Partial<Record<ProviderName, string>>>("providerModels", {});
    const currentModel =
      providerModels[provider]?.trim() ||
      configuration.get<string>("model", "").trim() ||
      providerDefaults[provider].model;
    const model = await vscode.window.showInputBox({
      prompt: `Model identifier for ${provider}`,
      value: currentModel,
      ignoreFocusOut: true
    });
    if (model === undefined) {
      return;
    }
    if (!model.trim()) {
      throw new Error("The model identifier cannot be empty.");
    }
    providerModels[provider] = model.trim();
    await configuration.update("providerModels", providerModels, vscode.ConfigurationTarget.Global);
    await configuration.update("model", model.trim(), vscode.ConfigurationTarget.Global);
  }

  private async pickGroqModel(models: string[]): Promise<string | undefined> {
    const selectedModel = await vscode.window.showQuickPick(
      models.map((id) => ({
        label: id,
        description: id === providerDefaults.groq.model ? "Recommended default" : undefined
      })),
      {
        placeHolder: "Choose a model available to this Groq API key",
        ignoreFocusOut: true
      }
    );
    return selectedModel?.label;
  }
}
