import { ProviderConfig } from "../config/settingsManager";

export type ModelRoute = "Coding" | "Vision" | "Reasoning";

export function selectModelRoute(
  prompt: string,
  hasImages: boolean,
  config: ProviderConfig
): { route: ModelRoute; model: string } {
  if (hasImages) {
    return { route: "Vision", model: config.visionModel || config.model };
  }
  const reasoningPattern =
    /\b(sql|database|schema|architecture|refactor|debug|root cause|multi-file|algorithm|trade-off|tradeoff)\b/i;
  if (reasoningPattern.test(prompt)) {
    return { route: "Reasoning", model: config.reasoningModel || config.model };
  }
  return { route: "Coding", model: config.codingModel || config.model };
}
