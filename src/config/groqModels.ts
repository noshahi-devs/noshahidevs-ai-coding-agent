export function parseGroqModelIds(payload: unknown): string[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    !Array.isArray(payload.data)
  ) {
    return [];
  }

  return payload.data
    .filter((model): model is { id: string; active?: boolean } =>
      typeof model === "object" &&
      model !== null &&
      "id" in model &&
      typeof model.id === "string" &&
      (!("active" in model) || model.active !== false)
    )
    .map((model) => model.id);
}
