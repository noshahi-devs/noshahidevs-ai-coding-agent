import assert from "node:assert/strict";
import test from "node:test";

const destructivePattern =
  /\b(rm\s+-rf|remove-item\s+-recurse|drop\s+table|git\s+push\s+--force|format\s+[a-z]:)\b/i;

test("destructive command guard recognizes destructive operations", () => {
  assert.equal(destructivePattern.test("rm -rf build"), true);
  assert.equal(destructivePattern.test("DROP TABLE users"), true);
  assert.equal(destructivePattern.test("git push --force origin main"), true);
  assert.equal(destructivePattern.test("npm run build"), false);
});
