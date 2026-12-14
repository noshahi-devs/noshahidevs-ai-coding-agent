import * as vscode from "vscode";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { isDestructiveCommand } from "./commandPolicy";

export { isDestructiveCommand, isSafeAutoCommand } from "./commandPolicy";

const execAsync = promisify(exec);

export async function runTerminal(command: string, signal?: AbortSignal): Promise<{
  stdout: string;
  stderr: string;
}> {
  if (isDestructiveCommand(command)) {
    throw new Error("Destructive commands are blocked.");
  }
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!root) {
    throw new Error("Open a workspace folder before running commands.");
  }

  try {
    const result = await execAsync(command, {
      cwd: root,
      timeout: 120_000,
      maxBuffer: 1024 * 1024 * 10,
      signal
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
