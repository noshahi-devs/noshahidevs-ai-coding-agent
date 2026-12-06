import * as vscode from "vscode";

interface Checkpoint {
  id: string;
  files: Array<{ uri: vscode.Uri; content: string | null }>;
}

export class CheckpointManager {
  private readonly checkpoints: Checkpoint[] = [];

  async create(files: vscode.Uri[]): Promise<string> {
    const id = `checkpoint-${Date.now()}`;
    const snapshots = await Promise.all(files.map(async (uri) => {
      try {
        const document = await vscode.workspace.openTextDocument(uri);
        return { uri, content: document.getText() };
      } catch {
        return { uri, content: null };
      }
    }));
    this.checkpoints.push({ id, files: snapshots });
    return id;
  }

  async revertLast(): Promise<number> {
    const checkpoint = this.checkpoints.pop();
    if (!checkpoint) {
      return 0;
    }
    const edit = new vscode.WorkspaceEdit();
    for (const snapshot of checkpoint.files) {
      if (snapshot.content === null) {
        try {
          await vscode.workspace.fs.delete(snapshot.uri, { useTrash: true });
        } catch {
          // The snapshot may refer to a file that was never created.
        }
      } else {
        await vscode.workspace.fs.writeFile(
          snapshot.uri,
          Buffer.from(snapshot.content, "utf8")
        );
      }
    }
    await vscode.workspace.applyEdit(edit);
    return checkpoint.files.length;
  }
}
