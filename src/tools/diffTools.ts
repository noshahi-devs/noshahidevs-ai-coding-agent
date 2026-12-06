import * as vscode from "vscode";

export interface PendingEdit {
  id: string;
  uri: vscode.Uri;
  proposedUri: vscode.Uri;
  proposedContent: string;
  createIfMissing: boolean;
}

export class DiffTools {
  private readonly pending = new Map<string, PendingEdit>();
  private readonly proposedDocuments = new Map<string, string>();

  constructor(private readonly contentProvider: ProposalContentProvider) {}

  async preview(
    uri: vscode.Uri,
    proposedContent: string,
    createIfMissing: boolean
  ): Promise<PendingEdit> {
    let exists = true;
    try {
      await vscode.workspace.fs.stat(uri);
    } catch {
      exists = false;
    }
    if (!exists && !createIfMissing) {
      throw new Error(`File does not exist: ${vscode.workspace.asRelativePath(uri)}`);
    }

    const id = `edit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const proposedUri = vscode.Uri.from({
      scheme: "noshahidevs-proposal",
      path: `/${encodeURIComponent(id)}${uri.path}`
    });
    this.proposedDocuments.set(proposedUri.toString(), proposedContent);
    this.contentProvider.set(proposedUri, proposedContent);

    const edit: PendingEdit = {
      id,
      uri,
      proposedUri,
      proposedContent,
      createIfMissing
    };
    this.pending.set(id, edit);
    await vscode.commands.executeCommand(
      "vscode.diff",
      exists ? uri : vscode.Uri.parse("untitled:" + uri.path),
      proposedUri,
      `NoshahiDevs Proposed Edit: ${vscode.workspace.asRelativePath(uri)}`
    );
    return edit;
  }

  getPending(id: string): PendingEdit | undefined {
    return this.pending.get(id);
  }

  async accept(id: string): Promise<void> {
    const edit = this.pending.get(id);
    if (!edit) {
      throw new Error("This edit is no longer pending.");
    }
    const lastSlash = edit.uri.path.lastIndexOf("/");
    const parentPath = lastSlash > -1 ? edit.uri.path.slice(0, lastSlash) : "/";
    await vscode.workspace.fs.createDirectory(
      edit.uri.with({ path: parentPath })
    );
    await vscode.workspace.fs.writeFile(
      edit.uri,
      Buffer.from(edit.proposedContent, "utf8")
    );
    this.pending.delete(id);
  }

  reject(id: string): void {
    this.pending.delete(id);
  }
}

export class ProposalContentProvider implements vscode.TextDocumentContentProvider {
  private readonly contents = new Map<string, string>();

  set(uri: vscode.Uri, content: string): void {
    this.contents.set(uri.toString(), content);
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.toString()) ?? "";
  }
}
