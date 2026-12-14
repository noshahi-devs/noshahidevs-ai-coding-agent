import * as vscode from "vscode";

export class FileTools {
  getWorkspaceFolders(): readonly vscode.WorkspaceFolder[] {
    return vscode.workspace.workspaceFolders ?? [];
  }

  async listFiles(pattern = "**/*", limit = 200): Promise<string[]> {
    const files = await vscode.workspace.findFiles(
      pattern,
      "{**/node_modules/**,**/bin/**,**/obj/**,**/dist/**,**/.git/**}",
      limit
    );
    return files.map((file) => vscode.workspace.asRelativePath(file));
  }

  async readFile(relativePath: string): Promise<string> {
    const uri = this.resolve(relativePath);
    const document = await vscode.workspace.openTextDocument(uri);
    return document
      .getText()
      .split(/\r?\n/)
      .map((line, index) => `${index + 1}: ${line}`)
      .join("\n");
  }

  async search(query: string, limit = 30): Promise<string[]> {
    const results: string[] = [];
    const files = await vscode.workspace.findFiles(
      "**/*",
      "{**/node_modules/**,**/bin/**,**/obj/**,**/dist/**,**/.git/**}",
      1000
    );
    for (const file of files) {
      if (results.length >= limit) {
        break;
      }
      try {
        const document = await vscode.workspace.openTextDocument(file);
        const text = document.getText();
        if (!text.includes(query)) {
          continue;
        }
        text.split(/\r?\n/).forEach((line, index) => {
          if (line.includes(query) && results.length < limit) {
            results.push(
              `${vscode.workspace.asRelativePath(file)}:${index + 1}: ${line.trim()}`
            );
          }
        });
      } catch {
        // Skip binary and unreadable files.
      }
    }
    return results;
  }

  resolve(relativePath: string): vscode.Uri {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      throw new Error("Open a workspace folder before using file tools.");
    }
    const segments = relativePath.replace(/\\/g, "/").split("/");
    if (
      !relativePath.trim() ||
      relativePath.startsWith("/") ||
      /^[a-z]:/i.test(relativePath) ||
      segments.some((segment) => segment === "..")
    ) {
      throw new Error("File paths must stay inside the active workspace.");
    }
    return vscode.Uri.joinPath(folder.uri, ...segments.filter(Boolean));
  }
}
