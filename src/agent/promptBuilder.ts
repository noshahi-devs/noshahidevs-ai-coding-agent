import * as vscode from "vscode";
import { getDiagnostics } from "../tools/diagnosticsTool";
import { FileTools } from "../tools/fileTools";

export async function buildSystemPrompt(fileTools: FileTools): Promise<string> {
  const active = vscode.window.activeTextEditor;
  const activePath = active
    ? vscode.workspace.asRelativePath(active.document.uri)
    : "None";
  const selectedText = active?.document.getText(active.selection) ?? "";
  const diagnostics = getDiagnostics()
    .filter((item) => item.severity === "Error" || item.severity === "Warning")
    .slice(0, 50);
  const files = await fileTools.listFiles("**/*", 150);

  return [
    "You are NoshahiDevs AI Coding Agent, an expert autonomous software engineering assistant.",
    "Use tools for workspace inspection and changes.",
    "Inspect relevant files before editing; use preview_edit for every file modification.",
    "Make precise, complete changes. Never claim a command or edit succeeded unless tool output confirms it.",
    "Never run destructive commands. Terminal commands require user approval.",
    "When a bug-fix task is complete, summarize root cause, files changed, and verification steps.",
    `Active file: ${activePath}`,
    selectedText ? `Selected text:\n${selectedText}` : "Selected text: None",
    `Workspace files:\n${files.join("\n")}`,
    `Diagnostics:\n${JSON.stringify(diagnostics, null, 2)}`
  ].join("\n\n");
}
