import assert from "node:assert/strict";
import test from "node:test";
import { isDestructiveCommand, isSafeAutoCommand } from "../tools/commandPolicy";

test("destructive command guard recognizes destructive operations", () => {
  assert.equal(isDestructiveCommand("rm -rf build"), true);
  assert.equal(isDestructiveCommand("DROP TABLE users"), true);
  assert.equal(isDestructiveCommand("git push --force origin main"), true);
  assert.equal(isDestructiveCommand("npm run build"), false);
});

test("Auto mode only allows the intended exact local build and inspection commands", () => {
  assert.equal(isSafeAutoCommand("npm run build"), true);
  assert.equal(isSafeAutoCommand(" git diff --stat "), true);
  assert.equal(isSafeAutoCommand("npm run build && whoami"), false);
  assert.equal(isSafeAutoCommand("npm install"), false);
});
