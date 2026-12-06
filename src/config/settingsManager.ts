import * as vscode from "vscode";
import { parseGroqModelIds } from "./groqModels";

export type ProviderName = "gemini" | "groq" | "openrouter" | "ollama";

export interface ProviderConfig {
  provider: ProviderName;
  model: string;
  baseUrl: string;
  apiKey: string;
  autoApproveReads: boolean;
}

const providerDefaults: Record<ProviderName, { baseUrl: string; model: string }> = {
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
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5-coder:1.5b"
  }
};

export class SettingsManager {
  constructor(private readonly secrets: vscode.SecretStorage) {}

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
    const customBaseUrl = configuration.get<string>("baseUrl", "").trim();
    const apiKey = (await this.secrets.get(`noshahidevs.apiKey.${provider}`)) ?? "";

    return {
      provider,
      model,
      baseUrl: customBaseUrl || defaults.baseUrl,
      apiKey,
      autoApproveReads: configuration.get<boolean>("autoApproveReads", true)
    };
  }

  async configureProvider(): Promise<void> {
    const provider = await vscode.window.showQuickPick(
      [
        { label: "Gemini", value: "gemini" as const },
        { label: "Groq", value: "groq" as const },
        { label: "OpenRouter", value: "openrouter" as const },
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
