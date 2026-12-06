import * as vscode from "vscode";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const destructivePattern =
  /\b(rm\s+-rf|remove-item\s+-recurse|drop\s+table|git\s+push\s+--force|format\s+[a-z]:)\b/i;

export function isDestructiveCommand(command: string): boolean {
  return destructivePattern.test(command);
}

export async function runTerminal(command: string): Promise<{
  stdout: string;
  stderr: string;
}> {
  if (destructivePattern.test(command)) {
    throw new Error("Destructive commands are blocked.");
  }
  const approved = await vscode.window.showWarningMessage(
    `Run terminal command?\n${command}`,
    { modal: true },
    "Allow Command"
  );
  if (approved !== "Allow Command") {
    throw new Error("Terminal command cancelled by the user.");
  }

  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!root) {
    throw new Error("Open a workspace folder before running commands.");
  }

  try {
    const result = await execAsync(command, {
      cwd: root,
      timeout: 120_000,
      maxBuffer: 1024 * 1024 * 10
    });
    return { stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const executionError = error as { stdout?: string; stderr?: string; message?: string };
    throw new Error(
      [
        executionError.message ?? "Command failed.",
        executionError.stdout ?? "",
        executionError.stderr ?? ""
      ].filter(Boolean).join("\n")
    );
  }
}
