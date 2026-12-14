const destructivePattern =
  /\b(rm\s+-rf|remove-item\s+-recurse|drop\s+table|git\s+push\s+--force|format\s+[a-z]:)\b/i;

export function isDestructiveCommand(command: string): boolean {
  return destructivePattern.test(command);
}

export function isSafeAutoCommand(command: string): boolean {
  const normalized = command.trim().replace(/\s+/g, " ").toLowerCase();
  return /^(git status(?: --short)?|git diff(?: --stat)?|npm run (?:build|compile|test|lint)|npm test)$/.test(
    normalized
  );
}
