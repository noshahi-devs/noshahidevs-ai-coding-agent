import * as vscode from "vscode";

export function getDiagnostics(): Array<{
  path: string;
  line: number;
  severity: string;
  message: string;
}> {
  const severities = ["Hint", "Information", "Warning", "Error"];
  return vscode.languages.getDiagnostics().flatMap(([uri, diagnostics]) =>
    diagnostics.map((diagnostic) => ({
      path: vscode.workspace.asRelativePath(uri),
      line: diagnostic.range.start.line + 1,
      severity: severities[diagnostic.severity] ?? "Unknown",
      message: diagnostic.message
    }))
  );
}
