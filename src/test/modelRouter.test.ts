import assert from "node:assert/strict";
import test from "node:test";
import { selectModelRoute } from "../agent/modelRouter";
import { formatImageDataUrl } from "../agent/imagePayload";

test("task router selects vision, reasoning, and coding routes", () => {
  const config = {
    provider: "openai" as const,
    model: "primary",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "test",
    autoApproveReads: true,
    codingModel: "coding-model",
    visionModel: "vision-model",
    reasoningModel: "reasoning-model"
  };
  assert.equal(selectModelRoute("describe this UI", true, config).route, "Vision");
  assert.equal(selectModelRoute("design the SQL database schema", false, config).route, "Reasoning");
  assert.equal(selectModelRoute("fix the login component", false, config).route, "Coding");
});

test("image payload formats supported image files as base64 data URLs", () => {
  assert.equal(
    formatImageDataUrl("png", Buffer.from("image").toString("base64")),
    "data:image/png;base64,aW1hZ2U="
  );
  assert.equal(formatImageDataUrl("jpeg", "abc"), "data:image/jpeg;base64,abc");
});
