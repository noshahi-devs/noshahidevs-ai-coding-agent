import * as vscode from "vscode";
import { ProposalContentProvider } from "./diffTools";

export interface WorkspaceChange {
  id: string;
  groupId: string;
  path: string;
  uri: vscode.Uri;
  original: string | null;
  current: string | null;
  added: number;
  removed: number;
}

export interface WorkspaceSnapshot {
  files: Map<string, { uri: vscode.Uri; content: string }>;
}

export class WorkspaceChanges {
  private readonly changes = new Map<string, WorkspaceChange>();

  constructor(private readonly contentProvider: ProposalContentProvider) {}

  list(): WorkspaceChange[] {
    return [...this.changes.values()];
  }

  async revertLast(): Promise<boolean> {
    const last = [...this.changes.values()].pop();
    if (!last) {
      return false;
    }
    const group = [...this.changes.values()]
      .filter((change) => change.groupId === last.groupId)
      .reverse();
    for (const change of group) {
      await this.revert(change.uri);
    }
    return true;
  }

  async captureWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      throw new Error("Open a workspace folder before running commands.");
    }
    const uris = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, "**/*"),
      "{**/.git/**,**/node_modules/**,**/dist/**,**/out/**,**/build/**,**/.venv/**}",
      5000
    );
    if (uris.length >= 5000) {
      throw new Error("This workspace is too large to safely track command changes.");
    }
    const files = new Map<string, { uri: vscode.Uri; content: string }>();
    for (let offset = 0; offset < uris.length; offset += 40) {
      const batch = await Promise.all(uris.slice(offset, offset + 40).map(async (uri) => {
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          if (bytes.length > 1024 * 1024 || bytes.includes(0)) {
            return undefined;
          }
          return { uri, content: Buffer.from(bytes).toString("utf8") };
        } catch (error) {
          if (error instanceof vscode.FileSystemError && error.code === "FileNotFound") {
            return undefined;
          }
          throw error;
        }
      }));
      for (const file of batch) {
        if (file) files.set(file.uri.toString(), file);
      }
    }
    return { files };
  }

  async recordWorkspaceChanges(before: WorkspaceSnapshot): Promise<void> {
    const after = await this.captureWorkspaceSnapshot();
    const paths = new Set([...before.files.keys(), ...after.files.keys()]);
    const groupId = `command-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    for (const key of paths) {
      const previous = before.files.get(key);
      const current = after.files.get(key);
      if (previous?.content === current?.content) {
        continue;
      }
      const prior = this.changes.get(key);
      const original = prior ? prior.original : previous?.content ?? null;
      const currentContent = current?.content ?? null;
      if (original === currentContent) {
        this.changes.delete(key);
        continue;
      }
      const uri = current?.uri ?? previous?.uri;
      if (!uri) {
        continue;
      }
      const change = this.makeChange(
        uri,
        vscode.workspace.asRelativePath(uri),
        original,
        currentContent,
        groupId
      );
      this.changes.set(key, change);
    }
  }

  async write(uri: vscode.Uri, content: string, createIfMissing: boolean): Promise<WorkspaceChange> {
    const path = vscode.workspace.asRelativePath(uri);
    const prior = this.changes.get(uri.toString());
    let original = prior?.original ?? null;
    if (!prior) {
      try {
        original = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
      } catch (error) {
        const missing = error instanceof vscode.FileSystemError && error.code === "FileNotFound";
        if (!missing) {
          throw error;
        }
        if (!createIfMissing) {
          throw new Error(`File does not exist: ${path}`);
        }
      }
    }
    const lastSlash = uri.path.lastIndexOf("/");
    await vscode.workspace.fs.createDirectory(
      uri.with({ path: lastSlash > 0 ? uri.path.slice(0, lastSlash + 1) : "/" })
    );
    await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
    const change = this.makeChange(uri, path, original, content);
    this.changes.set(uri.toString(), change);
    return change;
  }

  async delete(uri: vscode.Uri): Promise<WorkspaceChange> {
    const path = vscode.workspace.asRelativePath(uri);
    const prior = this.changes.get(uri.toString());
    let original = prior?.original ?? null;
    if (!prior) {
      original = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
    }
    await vscode.workspace.fs.delete(uri);
    const change = this.makeChange(uri, path, original, null);
    this.changes.set(uri.toString(), change);
    return change;
  }

  async keep(uri: vscode.Uri): Promise<void> {
    const document = vscode.workspace.textDocuments.find(
      (candidate) => candidate.uri.toString() === uri.toString()
    );
    const saved = document ? await document.save() : await vscode.workspace.saveAll(false);
    if (!saved) {
      throw new Error(`Could not save changes for ${vscode.workspace.asRelativePath(uri)}.`);
    }
    this.changes.delete(uri.toString());
  }

  async revert(uri: vscode.Uri): Promise<void> {
    const change = this.changes.get(uri.toString());
    if (!change) {
      return;
    }
    if (change.original === null) {
      await vscode.workspace.fs.delete(uri, { useTrash: true });
    } else {
      await vscode.workspace.fs.writeFile(uri, Buffer.from(change.original, "utf8"));
    }
    this.changes.delete(uri.toString());
  }

  async keepAll(): Promise<void> {
    const saved = await vscode.workspace.saveAll(false);
    if (!saved) {
      throw new Error("Could not save all workspace changes.");
    }
    this.changes.clear();
  }

  async revertAll(): Promise<void> {
    for (const change of [...this.changes.values()].reverse()) {
      await this.revert(change.uri);
    }
  }

  async openDiff(uri: vscode.Uri): Promise<void> {
    const change = this.changes.get(uri.toString());
    if (!change) {
      throw new Error("That file change is no longer pending.");
    }
    const originalUri = vscode.Uri.from({
      scheme: "noshahidevs-proposal",
      path: `/snapshot-${encodeURIComponent(change.id)}`
    });
    const currentUri = vscode.Uri.from({
      scheme: "noshahidevs-proposal",
      path: `/current-${encodeURIComponent(change.id)}`
    });
    this.contentProvider.set(originalUri, change.original ?? "");
    this.contentProvider.set(currentUri, change.current ?? "");
    await vscode.commands.executeCommand(
      "vscode.diff",
      originalUri,
      currentUri,
      `NoshahiDevs Changes: ${change.path}`
    );
  }

  private makeChange(
    uri: vscode.Uri,
    path: string,
    original: string | null,
    current: string | null,
    groupId?: string
  ): WorkspaceChange {
    const oldLines = original?.split(/\r?\n/) ?? [];
    const newLines = current?.split(/\r?\n/) ?? [];
    let prefix = 0;
    while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) {
      prefix++;
    }
    let suffix = 0;
    while (
      suffix < oldLines.length - prefix &&
      suffix < newLines.length - prefix &&
      oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
    ) {
      suffix++;
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return {
      id,
      groupId: groupId ?? id,
      path,
      uri,
      original,
      current,
      added: newLines.length - prefix - suffix,
      removed: oldLines.length - prefix - suffix
    };
  }
}
