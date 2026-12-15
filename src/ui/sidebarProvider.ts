import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import logoDataUri from "../../media/icon.png";
import { ProviderName, SettingsManager } from "../config/settingsManager";
import { AgentLoop } from "../agent/agentLoop";
import { ProviderRequestError } from "../agent/llmClient";
import { DiffTools, ProposalContentProvider } from "../tools/diffTools";
import { WorkspaceChanges } from "../tools/workspaceChanges";
import { CheckpointManager } from "../utils/checkpointManager";
import { FileTools } from "../tools/fileTools";
import { SessionHistory, StoredChatAttachment } from "../utils/sessionHistory";
import { isSafeAutoCommand } from "../tools/terminalTool";
import { ToolApprovalRequest } from "../agent/agentLoop";

export interface SidebarDependencies {
  settings: SettingsManager;
  diffTools: DiffTools;
  checkpoints: CheckpointManager;
  changes: WorkspaceChanges;
  sessions: SessionHistory;
}

type PermissionMode = "manual" | "auto";
type PermissionKind = "write" | "command" | "network";

interface RecentFolder {
  uri: string;
  name: string;
  path: string;
}

interface AttachedItem {
  id: string;
  name: string;
  path: string;
  type: "file" | "image" | "video" | "document" | "mention" | "folder" | "symbol" | "skill";
  content?: string;
}

const maxImageSize = 5 * 1024 * 1024;
const imageMimeTypes: Record<string, string> = {
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "noshahidevs.chatView";
  private static readonly recentFoldersKey = "noshahidevs.recentFolders";
  private view?: vscode.WebviewView;
  private workspaceListener?: vscode.Disposable;
  private dependencies?: SidebarDependencies;
  private mode: PermissionMode;
  private activeRun?: AbortController;
  private activeRunSessionId?: string;
  private actionAvailable = false;
  private readonly pendingApprovals = new Map<string, {
    kind: PermissionKind;
    resolve: (approved: boolean) => void;
  }>();
  private readonly sessionApprovals = new Set<PermissionKind>();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly state: vscode.Memento,
    private readonly initializeDependencies: () => SidebarDependencies,
    private readonly output: vscode.OutputChannel
  ) {
    this.mode = state.get<PermissionMode>("noshahidevs.permissionMode", "manual");
  }

  private get settings(): SettingsManager {
    return this.getDependencies().settings;
  }

  private get diffTools(): DiffTools {
    return this.getDependencies().diffTools;
  }

  private get checkpoints(): CheckpointManager {
    return this.getDependencies().checkpoints;
  }

  private get fileTools(): FileTools {
    return new FileTools();
  }

  private get changes(): WorkspaceChanges {
    return this.getDependencies().changes;
  }

  private get sessions(): SessionHistory {
    return this.getDependencies().sessions;
  }

  private getDependencies(): SidebarDependencies {
    if (!this.dependencies) {
      this.dependencies = this.initializeDependencies();
    }
    return this.dependencies;
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    this.workspaceListener?.dispose();
    this.workspaceListener = vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void this.updateRecentFolders().catch((error: unknown) => {
        console.error("[NoshahiDevs AI Coding Agent] Could not update recent folders.", error);
        this.post({ type: "error", text: "Could not update recent folders." });
      });
    });
    webviewView.onDidDispose(() => {
      this.activeRun?.abort();
      this.workspaceListener?.dispose();
      this.workspaceListener = undefined;
      this.view = undefined;
      for (const approval of this.pendingApprovals.values()) {
        approval.resolve(false);
      }
      this.pendingApprovals.clear();
    });
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")]
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (message) => {
      try {
        switch (message.type) {
          case "send":
            await this.runAgent(
              String(message.text ?? ""),
              Array.isArray(message.attachments) ? message.attachments as AttachedItem[] : []
            );
            break;
          case "copyPrompt":
            try {
              await vscode.env.clipboard.writeText(String(message.text ?? ""));
              this.post({ type: "copyResult", requestId: String(message.requestId ?? ""), success: true });
            } catch (error) {
              console.error("[NoshahiDevs AI Coding Agent] Could not copy prompt.", error);
              this.post({
                type: "copyResult",
                requestId: String(message.requestId ?? ""),
                success: false,
                error: "Could not copy the prompt to the clipboard."
              });
            }
            break;
          case "configure":
            await this.settings.configureProvider();
            await this.sendStatus();
            break;
          case "openSettings":
            await vscode.commands.executeCommand("workbench.action.openSettings", "noshahidevs");
            break;
          case "settings":
            await this.sendWebSettings();
            break;
          case "providerChanged":
            await this.sendWebSettings(String(message.provider) as ProviderName);
            break;
          case "saveSettings":
            try {
              const provider = String(message.provider) as ProviderName;
              const apiKey = String(message.apiKey ?? "").trim();
              if (apiKey) await this.settings.saveApiKey(provider, apiKey);
              await this.settings.saveWebSettings(
                provider,
                String(message.model ?? ""),
                String(message.ollamaBaseUrl ?? ""),
                {
                  codingModel: String(message.codingModel ?? ""),
                  visionModel: String(message.visionModel ?? ""),
                  reasoningModel: String(message.reasoningModel ?? "")
                }
              );
              this.post({ type: "settingsSaved", settings: await this.settings.getWebSettings() });
              await this.sendStatus();
            } catch (error) {
              this.logDiagnostic("Could not save provider settings", error);
              this.post({
                type: "settingsSaveError",
                text: error instanceof Error ? error.message : String(error)
              });
            }
            break;
          case "saveOllamaBaseUrl":
            try {
              const baseUrl = await this.settings.saveOllamaBaseUrl(String(message.baseUrl ?? ""));
              this.post({ type: "ollamaBaseUrlSaved", baseUrl });
            } catch (error) {
              this.logDiagnostic("Could not save Ollama Base URL", error);
              this.post({
                type: "ollamaBaseUrlError",
                text: error instanceof Error ? error.message : String(error)
              });
            }
            break;
          case "testOllamaConnection":
            await this.testOllamaConnection(String(message.baseUrl ?? ""));
            break;
          case "reload":
            await vscode.commands.executeCommand("workbench.action.reloadWindow");
            break;
          case "searchFiles":
            await this.sendFileMatches(String(message.query ?? ""));
            break;
          case "pickAttachments":
            await this.pickAttachments(String(message.kind ?? "file"));
            break;
          case "newChat":
            await this.newChat();
            break;
          case "loadSession":
            await this.loadSession(String(message.id));
            break;
          case "deleteSession":
            await this.deleteSession(String(message.id));
            break;
          case "clearChat":
            await this.clearChat();
            break;
          case "exportChat":
            await this.exportChat();
            break;
          case "setPermissionMode":
            await this.setPermissionMode(message.mode === "auto" ? "auto" : "manual");
            break;
          case "approveOperation":
            this.resolveApproval(String(message.id), String(message.decision));
            break;
          case "stop":
            this.activeRun?.abort();
            for (const id of this.pendingApprovals.keys()) {
              this.resolveApproval(id, "reject");
            }
            break;
          case "openFolder":
            await this.openFolderPicker();
            break;
          case "openRecentFolder":
            await this.openRecentFolder(String(message.uri ?? ""));
            break;
          case "openChange":
            await this.changes.openDiff(this.fileTools.resolve(String(message.path)));
            break;
          case "keepChange":
            await this.changes.keep(this.fileTools.resolve(String(message.path)));
            this.updateUndoAvailability();
            await this.sendChanges();
            break;
          case "revertChange":
            await this.changes.revert(this.fileTools.resolve(String(message.path)));
            this.updateUndoAvailability();
            await this.sendChanges();
            break;
          case "saveAllChanges":
            await this.changes.keepAll();
            this.updateUndoAvailability();
            await this.sendChanges();
            break;
          case "rejectAllChanges":
            await this.changes.revertAll();
            this.updateUndoAvailability();
            await this.sendChanges();
            break;
          case "undo":
            await this.undoLast();
            break;
          case "acceptDiff":
            await this.acceptDiff(String(message.id));
            break;
          case "rejectDiff":
            this.diffTools.reject(String(message.id));
            break;
        }
      } catch (error) {
        this.logDiagnostic(`Webview action failed (${String(message.type ?? "unknown")})`, error);
        this.post({
          type: "error",
          text: error instanceof Error ? error.message : String(error)
        });
      }
    });

    void this.initializeChat().catch((error: unknown) => {
      console.error("[NoshahiDevs AI Coding Agent] Could not initialize chat history.", error);
      this.post({ type: "error", text: "Could not load chat history." });
    });
    void this.sendStatus().catch((error: unknown) => {
      console.error(
        "[NoshahiDevs AI Coding Agent] Could not load provider status.",
        error
      );
      this.post({
        type: "error",
        text: "Could not load provider status. See the Extension Host Debug Console for details."
      });
    });
  }

  async runAgent(prompt: string, attachments: AttachedItem[] = []): Promise<void> {
    if (!prompt.trim() && attachments.length === 0) {
      return;
    }
    if (this.activeRun) {
      this.post({ type: "error", text: "An agent run is already active. Stop it before starting another." });
      return;
    }
    const session = await this.sessions.ensureCurrent();
    this.activeRunSessionId = session.id;
    const controller = new AbortController();
    this.activeRun = controller;
    try {
      const request = await this.buildPromptWithAttachments(prompt, attachments);
      const imageAttachments = attachments
        .filter((item) => item.type === "image" && typeof item.content === "string" && item.content.startsWith("data:image/"))
        .map((item) => ({
          id: item.id,
          name: item.name,
          type: "image" as const,
          content: item.content as string
        }));
      this.post({
        type: "user",
        text: prompt || attachments.map((item) => `@${item.name}`).join(" "),
        attachments: imageAttachments
      });
      this.post({ type: "thinking", active: true });
      const agent = new AgentLoop(
        this.settings,
        this.diffTools,
        this.checkpoints,
        (message) => this.post(message),
        this.changes,
        (request) => this.authorize(request),
        controller.signal
      );
      await agent.run(
        request,
        imageAttachments.map((item) => item.content)
      );
    } catch (error) {
      const requestError = error instanceof ProviderRequestError ? error : undefined;
      this.logDiagnostic("Provider request failed", error, requestError?.detail);
      this.post({
        type: "error",
        text: controller.signal.aborted
          ? "Generation stopped."
          : error instanceof Error ? error.message : String(error),
        title: requestError?.title,
        detail: requestError?.detail,
        suggestion: requestError?.suggestion
      });
    } finally {
      this.activeRun = undefined;
      this.activeRunSessionId = undefined;
      this.post({ type: "thinking", active: false });
    }
  }

  post(message: Record<string, unknown>): void {
    void this.view?.webview.postMessage(message);
    if (message.type === "changes" && Array.isArray(message.changes) && message.changes.length > 0) {
      if (!this.actionAvailable) {
        this.actionAvailable = true;
        void this.view?.webview.postMessage({ type: "undoAvailability", enabled: true });
      }
    }
    if (message.type === "toolResult") {
      if (message.undoable === true) {
        this.actionAvailable = true;
        void this.view?.webview.postMessage({ type: "undoAvailability", enabled: true });
      }
      void this.sessions.addToolResult(
        String(message.id ?? ""),
        String(message.result ?? ""),
        message.success === true,
        this.activeRunSessionId
      ).then(() => this.sendHistory()).catch((error: unknown) => {
        console.error("[NoshahiDevs AI Coding Agent] Could not save tool output.", error);
      });
      return;
    }
    if (message.type === "user" || message.type === "assistant" || message.type === "error" || message.type === "tool") {
      const type = message.type;
      const text = typeof message.text === "string"
        ? message.text
        : type === "tool" ? `Tool call: ${String(message.name ?? "unknown")}` : "";
      const attachments = Array.isArray(message.attachments)
        ? message.attachments.filter((item): item is StoredChatAttachment =>
            Boolean(item) &&
            typeof item === "object" &&
            (item as StoredChatAttachment).type === "image" &&
            typeof (item as StoredChatAttachment).id === "string" &&
            typeof (item as StoredChatAttachment).name === "string" &&
            typeof (item as StoredChatAttachment).content === "string" &&
            (item as StoredChatAttachment).content.length <= maxImageSize * 2 &&
            /^data:image\/(?:bmp|gif|jpeg|png|svg\+xml|webp);base64,/i.test((item as StoredChatAttachment).content)
          )
        : undefined;
      void this.sessions.append({
        type,
        text,
        attachments: attachments?.length ? attachments : undefined,
        id: typeof message.id === "string" ? message.id : undefined,
        name: typeof message.name === "string" ? message.name : undefined,
        args: message.args && typeof message.args === "object"
          ? message.args as Record<string, unknown>
          : undefined
      }, this.activeRunSessionId).then(() => this.sendHistory()).catch((error: unknown) => {
        console.error("[NoshahiDevs AI Coding Agent] Could not save chat history.", error);
      });
    }
  }

  async sendStatus(): Promise<void> {
    const config = await this.settings.getConfig();
    this.post({
      type: "status",
      configured: config.provider === "ollama" || Boolean(config.apiKey),
      permissionMode: this.mode,
      workspace: vscode.workspace.workspaceFolders?.[0]
        ? {
            name: vscode.workspace.workspaceFolders[0].name,
            path: vscode.workspace.workspaceFolders[0].uri.fsPath
          }
        : undefined,
      recentFolders: this.getRecentFolders()
    });
    this.post({ type: "undoAvailability", enabled: this.actionAvailable });
    await this.sendChanges();
  }

  private async initializeChat(): Promise<void> {
    await this.updateRecentFolders();
    const session = await this.sessions.ensureCurrent();
    this.post({ type: "conversation", messages: session.messages });
    await this.sendHistory();
    await this.sendChanges();
  }

  private async sendHistory(): Promise<void> {
    this.post({
      type: "history",
      activeId: this.sessions.current()?.id,
      sessions: this.sessions.list().map((session) => ({
        id: session.id,
        title: session.title,
        updatedAt: session.updatedAt,
        messageCount: session.messages.length
      }))
    });
  }

  private async sendChanges(): Promise<void> {
    const changes = this.changes.list();
    this.post({
      type: "changes",
      changes: changes.map(({ path, added, removed }) => ({ path, added, removed })),
      added: changes.reduce((total, change) => total + change.added, 0),
      removed: changes.reduce((total, change) => total + change.removed, 0)
    });
  }

  private async newChat(): Promise<void> {
    const session = await this.sessions.create();
    this.actionAvailable = false;
    this.post({ type: "undoAvailability", enabled: false });
    this.post({ type: "conversation", messages: session.messages });
    await this.sendHistory();
  }

  private async loadSession(id: string): Promise<void> {
    const session = await this.sessions.load(id);
    this.actionAvailable = false;
    this.post({ type: "undoAvailability", enabled: false });
    this.post({ type: "conversation", messages: session.messages });
    await this.sendHistory();
  }

  private async deleteSession(id: string): Promise<void> {
    let active = await this.sessions.delete(id);
    if (!active) {
      active = await this.sessions.create();
    }
    this.actionAvailable = false;
    this.post({ type: "undoAvailability", enabled: false });
    this.post({ type: "conversation", messages: active.messages });
    await this.sendHistory();
  }

  private async clearChat(): Promise<void> {
    const session = await this.sessions.clear();
    this.actionAvailable = false;
    this.post({ type: "undoAvailability", enabled: false });
    this.post({ type: "conversation", messages: session.messages });
    await this.sendHistory();
  }

  private async exportChat(): Promise<void> {
    const session = await this.sessions.ensureCurrent();
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(`${session.title.replace(/[<>:"/\\|?*]/g, "_")}.md`),
      filters: { Markdown: ["md"] }
    });
    if (!uri) {
      return;
    }
    const markdown = [
      `# ${session.title}`,
      "",
      ...session.messages.map((message) =>
        `## ${message.type === "user" ? "You" : message.type === "tool" ? `Tool: ${message.name ?? ""}` : "NoshahiDevs"}\n\n${message.text}`
      )
    ].join("\n\n");
    await vscode.workspace.fs.writeFile(uri, Buffer.from(markdown, "utf8"));
  }

  private async setPermissionMode(mode: PermissionMode): Promise<void> {
    this.mode = mode;
    await this.state.update("noshahidevs.permissionMode", mode);
    this.post({ type: "permissionMode", mode });
  }

  private updateUndoAvailability(): void {
    this.actionAvailable = this.changes.list().length > 0;
    this.post({ type: "undoAvailability", enabled: this.actionAvailable });
  }

  private async sendWebSettings(provider?: ProviderName): Promise<void> {
    try {
      this.post({ type: "settingsData", ...(await this.settings.getWebSettings(provider)) });
    } catch (error) {
      this.logDiagnostic("Could not load provider settings", error);
      this.post({
        type: "settingsLoadError",
        text: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private async testOllamaConnection(baseUrl: string): Promise<void> {
    this.post({ type: "ollamaConnectionResult", status: "Testing connection…" });
    let normalizedUrl: string | undefined;
    try {
      normalizedUrl = await this.settings.saveOllamaBaseUrl(baseUrl);
      const count = await this.settings.testOllamaConnection(normalizedUrl);
      const status = `Connected (${count} model${count === 1 ? "" : "s"})`;
      this.output.appendLine(`[Ollama] Test connection succeeded: ${status}; URL: ${normalizedUrl}`);
      this.post({ type: "ollamaConnectionResult", success: true, status, baseUrl: normalizedUrl });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logDiagnostic(`Ollama connection test failed for ${baseUrl}`, error);
      this.post({
        type: "ollamaConnectionResult",
        success: false,
        status: detail,
        baseUrl: typeof normalizedUrl === "string" ? normalizedUrl : undefined
      });
    }
  }

  private logDiagnostic(operation: string, error: unknown, detail?: string): void {
    const errorText = error instanceof Error ? error.stack ?? error.message : String(error);
    this.output.appendLine(`${operation}: ${errorText}`);
    if (detail) this.output.appendLine(`Provider detail: ${detail}`);
    console.error(`[NoshahiDevs - AI Coding Agent] ${operation}`, error);
  }

  private async pickAttachments(kind: string): Promise<void> {
    if (kind === "activeEditor") {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        this.post({ type: "error", text: "Open a file in the editor to attach it." });
        return;
      }
      const path = vscode.workspace.asRelativePath(editor.document.uri);
      this.post({
        type: "attachmentsAdded",
        items: [{
          id: editor.document.uri.toString(),
          type: "file",
          name: path.split(/[\\/]/).pop() ?? path,
          path,
          content: editor.document.getText().slice(0, 24000)
        }]
      });
      return;
    }

    const filters: Record<string, string[]> = {
      image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"],
      video: ["mp4", "mov", "webm", "mkv", "avi"],
      document: ["pdf", "doc", "docx", "txt", "md", "csv", "rtf"],
      file: ["*"]
    };
    const type = filters[kind] ? kind : "file";
    const selections = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: true,
      openLabel: "Attach",
      filters: { [type === "file" ? "All files" : `${type[0].toUpperCase()}${type.slice(1)} files`]: filters[type] }
    });
    if (!selections?.length) {
      return;
    }
    const items = await Promise.all(selections.map(async (uri): Promise<AttachedItem> => {
      const name = uri.path.split("/").pop() ?? uri.fsPath;
      const item: AttachedItem = {
        id: uri.toString(),
        type: type as AttachedItem["type"],
        name,
        path: uri.fsPath
      };
      if (type === "image") {
        const extension = uri.path.slice(uri.path.lastIndexOf(".")).toLowerCase();
        const mimeType = imageMimeTypes[extension];
        if (!mimeType) {
          this.post({ type: "error", text: `Unsupported image type: ${name}` });
          return item;
        }
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          if (bytes.length > maxImageSize) {
            this.post({ type: "error", text: `${name} is larger than the 5 MB image preview limit.` });
            return item;
          }
          item.content = `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
        } catch (error) {
          console.error("[NoshahiDevs AI Coding Agent] Could not read selected image.", error);
          this.post({ type: "error", text: `Could not read image: ${name}` });
          return item;
        }
      }
      if (["txt", "md", "csv", "json", "js", "ts", "tsx", "jsx", "py", "html", "css", "xml", "yaml", "yml"].some((extension) => name.toLowerCase().endsWith(`.${extension}`))) {
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          if (bytes.length <= 24000 && !bytes.includes(0)) {
            item.content = Buffer.from(bytes).toString("utf8");
          }
        } catch (error) {
          console.error("[NoshahiDevs AI Coding Agent] Could not read selected attachment.", error);
        }
      }
      return item;
    }));
    this.post({ type: "attachmentsAdded", items: type === "image" ? items.filter((item) => Boolean(item.content)) : items });
  }

  private async buildPromptWithAttachments(prompt: string, attachments: AttachedItem[]): Promise<string> {
    const validTypes: AttachedItem["type"][] = ["file", "image", "video", "document", "mention", "folder", "symbol", "skill"];
    const validItems = attachments
      .filter((item) => item && validTypes.includes(item.type) && typeof item.name === "string" && typeof item.path === "string")
      .slice(0, 12);
    const sections: string[] = [];
    let remaining = 80000;
    for (const item of validItems) {
      if (item.type === "skill") {
        sections.push(`Workflow: ${item.name}\n${item.content ?? `Apply the ${item.name} workflow to the user's request.`}`);
        continue;
      }
      if (item.type === "image") {
        sections.push(`${item.type} (${item.name}): image attached; image data is not included in this text-only request.`);
        continue;
      }
      let content = typeof item.content === "string" ? item.content : "";
      if (!content && (item.type === "mention" || item.type === "symbol") && !item.path.startsWith("skill:")) {
        content = await this.fileTools.readFile(item.path);
      }
      const heading = `${item.type}${item.name ? ` (${item.name})` : ""}: ${item.path}`;
      if (content && remaining > 0) {
        const excerpt = content.slice(0, Math.min(24000, remaining));
        sections.push(`${heading}\n\`\`\`\n${excerpt}\n\`\`\``);
        remaining -= excerpt.length;
      } else {
        sections.push(heading);
      }
    }
    return sections.length
      ? `${prompt}\n\nAttached context:\n${sections.join("\n\n")}`.trim()
      : prompt;
  }

  private getRecentFolders(): RecentFolder[] {
    return this.state.get<RecentFolder[]>(SidebarProvider.recentFoldersKey, []);
  }

  private async updateRecentFolders(): Promise<void> {
    const current = vscode.workspace.workspaceFolders ?? [];
    if (current.length) {
      const stored = this.getRecentFolders();
      const updated = current.map((folder) => ({
        uri: folder.uri.toString(),
        name: folder.name,
        path: folder.uri.fsPath
      }));
      const recent = [...updated, ...stored.filter((folder) => !updated.some((item) => item.uri === folder.uri))]
        .slice(0, 8);
      await this.state.update(SidebarProvider.recentFoldersKey, recent);
    }
    await this.sendStatus();
  }

  private async openFolderPicker(): Promise<void> {
    const selection = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: "Open Folder"
    });
    if (selection?.[0]) {
      await vscode.commands.executeCommand("vscode.openFolder", selection[0]);
    }
  }

  private async openRecentFolder(uri: string): Promise<void> {
    const folder = this.getRecentFolders().find((item) => item.uri === uri);
    if (!folder) {
      throw new Error("That recent folder is no longer available.");
    }
    await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.parse(folder.uri));
  }

  private authorize(request: ToolApprovalRequest): Promise<boolean> {
    if (this.mode === "auto") {
      if (request.kind === "write") {
        return Promise.resolve(true);
      }
      if (request.kind === "network") {
        return Promise.resolve(true);
      }
      if (request.command && isSafeAutoCommand(request.command)) {
        return Promise.resolve(true);
      }
    }
    if (this.sessionApprovals.has(request.kind)) {
      return Promise.resolve(true);
    }
    const id = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.post({
      type: "approval",
      id,
      kind: request.kind,
      title: request.title,
      detail: request.detail,
      command: request.command
    });
    return new Promise((resolve) => this.pendingApprovals.set(id, {
      kind: request.kind,
      resolve
    }));
  }

  private resolveApproval(id: string, decision: string): void {
    const approval = this.pendingApprovals.get(id);
    if (!approval) {
      return;
    }
    this.pendingApprovals.delete(id);
    if (decision === "always") {
      this.sessionApprovals.add(approval.kind);
    }
    approval.resolve(decision === "approve" || decision === "always");
  }

  async sendFileMatches(query: string): Promise<void> {
    const fileTools = new FileTools();
    const files = await fileTools.listFiles("**/*", 250);
    const normalizedQuery = query.toLowerCase();
    const fileSuggestions = files
      .filter((path) => path.toLowerCase().includes(normalizedQuery))
      .map((path) => ({ label: path, path, type: "mention" }));
    const folders = new Set<string>();
    for (const path of files) {
      const segments = path.split(/[\\/]/);
      for (let index = 1; index < segments.length; index++) {
        const folder = segments.slice(0, index).join("/");
        if (folder.toLowerCase().includes(normalizedQuery)) {
          folders.add(folder);
        }
      }
    }
    const folderSuggestions = [...folders]
      .filter((folder) => folder.toLowerCase().includes(normalizedQuery))
      .slice(0, 8)
      .map((folder) => ({ label: `${folder}/`, path: folder, type: "folder" }));
    const symbolSuggestions: Array<{ label: string; path: string; type: string }> = [];
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor) {
      try {
        const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
          "vscode.executeDocumentSymbolProvider",
          activeEditor.document.uri
        );
        const relativePath = vscode.workspace.asRelativePath(activeEditor.document.uri);
        const addSymbols = (items: vscode.DocumentSymbol[]): void => {
          for (const symbol of items) {
            if (symbolSuggestions.length >= 8) return;
            if (symbol.name.toLowerCase().includes(normalizedQuery)) {
              symbolSuggestions.push({
                label: `${symbol.name} · ${relativePath}:${symbol.range.start.line + 1}`,
                path: relativePath,
                type: "symbol"
              });
            }
            addSymbols(symbol.children);
          }
        };
        addSymbols(symbols ?? []);
      } catch (error) {
        console.error("[NoshahiDevs AI Coding Agent] Could not query document symbols.", error);
      }
    }
    const skills = [
      { label: "Explain workflow", path: "skill:explain", type: "skill" },
      { label: "Review workflow", path: "skill:review", type: "skill" },
      { label: "Test workflow", path: "skill:test", type: "skill" }
    ].filter((item) => item.label.toLowerCase().includes(normalizedQuery) || item.path.includes(normalizedQuery));
    this.post({
      type: "fileMatches",
      query,
      items: [...fileSuggestions.slice(0, 15), ...folderSuggestions, ...symbolSuggestions.slice(0, 8), ...skills]
    });
  }

  async acceptDiff(id: string): Promise<void> {
    try {
      await this.diffTools.accept(id);
      this.post({ type: "assistant", text: "Accepted edit and saved the file." });
    } catch (error) {
      this.post({
        type: "error",
        text: error instanceof Error ? error.message : String(error)
      });
    }
  }

  async undoLast(): Promise<void> {
    const revertedChange = await this.changes.revertLast();
    const count = revertedChange ? 1 : await this.checkpoints.revertLast();
    this.actionAvailable = this.changes.list().length > 0;
    this.post({ type: "undoAvailability", enabled: this.actionAvailable });
    await this.sendChanges();
    this.post({
      type: "assistant",
      text: count > 0
        ? `Reverted ${count} file(s) to the previous checkpoint.`
        : "No reversible file change is pending. Terminal commands cannot always be rolled back automatically."
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "main.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "styles.css")
    );
    const iconUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "icon.png")
    );
    const activeFolder = vscode.workspace.workspaceFolders?.[0];
    const escapeHtml = (value: string): string => value
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const currentFolderName = activeFolder ? escapeHtml(activeFolder.name) : "No Workspace";
    const currentFolderPath = activeFolder ? escapeHtml(activeFolder.uri.fsPath) : "";
    const styleNonce = randomBytes(16).toString("base64");
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: ${webview.cspSource}; style-src 'nonce-${styleNonce}' ${webview.cspSource}; script-src ${webview.cspSource};">
  <link id="app-stylesheet" rel="preload" as="style" href="${styleUri}" />
  <style nonce="${styleNonce}">
    html, body { width: 100%; min-height: 100%; margin: 0; background: #1E1E1D; color: #F5F5F5; font-family: var(--vscode-font-family, sans-serif); }
    .splash { position: fixed; z-index: 10; inset: 0; display: grid; place-items: center; overflow: hidden; padding: 28px; background: radial-gradient(ellipse at center, #F5A62312 0, transparent 62%), var(--vscode-sideBar-background, #1E1E1D); color: var(--vscode-foreground, #FFF8EE); opacity: 1; visibility: visible; transition: opacity 380ms ease, visibility 380ms ease; }
    .splash.is-hiding { opacity: 0; visibility: hidden; pointer-events: none; }
    .splash-content { display: flex; flex-direction: column; align-items: center; width: min(100%, 300px); text-align: center; }
    .splash-logo-wrap { display: grid; place-items: center; width: 104px; height: 104px; margin-bottom: 22px; border-radius: 28px; background: radial-gradient(circle, #F5A62324 0, #F5A6230A 58%, transparent 72%); }
    .splash-logo { width: 76px; height: 76px; border-radius: 17px; background: #1E1E1E; object-fit: contain; box-shadow: 0 8px 26px #00000035; animation: splash-float 3s ease-in-out infinite; }
    .splash h1 { margin: 0; color: var(--vscode-foreground, #FFF8EE); font-size: 22px; font-weight: 700; letter-spacing: .2px; }
    .splash-subtitle { margin: 6px 0 27px; color: var(--vscode-descriptionForeground, #A7A7A7); font-size: 13px; letter-spacing: .35px; }
    .splash-progress { width: min(100%, 190px); height: 3px; overflow: hidden; border-radius: 99px; background: var(--vscode-progressBar-background, #F5A62335); }
    .splash-progress span { display: block; width: 42%; height: 100%; border-radius: inherit; background: var(--vscode-progressBar-background, #F5A623); box-shadow: 0 0 12px #F5A62388; animation: splash-progress 1.5s ease-in-out infinite; }
    .splash-status { min-height: 18px; margin: 12px 0 0; color: var(--vscode-descriptionForeground, #A7A7A7); font-size: 11px; }
    .splash-dismiss { margin-top: 21px; padding: 6px 12px; border: 1px solid var(--vscode-button-border, #3B3B3B); border-radius: 6px; background: var(--vscode-button-secondaryBackground, transparent); color: var(--vscode-button-secondaryForeground, var(--vscode-foreground, #FFF8EE)); font: inherit; font-size: 11px; cursor: pointer; }
    .splash-dismiss:hover { background: var(--vscode-button-secondaryHoverBackground, #ffffff12); }
    @keyframes splash-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
    @keyframes splash-progress { 0% { transform: translateX(-110%); } 100% { transform: translateX(250%); } }
    @media (prefers-reduced-motion: reduce) { .splash, .splash-logo, .splash-progress span { animation: none; transition: none; } }
    @media (forced-colors: active) { .splash { border: 1px solid CanvasText; background: Canvas; color: CanvasText; } .splash h1, .splash-subtitle, .splash-status { color: CanvasText; } .splash-dismiss { border: 1px solid ButtonText; color: ButtonText; } .splash-progress { border: 1px solid CanvasText; } }
  </style>
  <title>NoshahiDevs AI Coding Agent</title>
</head>
<body>
  <section class="splash" id="splash" aria-labelledby="splash-title">
    <div class="splash-content">
      <div class="splash-logo-wrap"><img class="splash-logo" src="${logoDataUri}" alt="" /></div>
      <h1 id="splash-title">NoshahiDevs</h1>
      <p class="splash-subtitle">AI Coding Agent for VS Code</p>
      <div class="splash-progress" aria-hidden="true"><span></span></div>
      <p class="splash-status" id="splash-status" role="status" aria-live="polite">Connecting to NoshahiDevs...</p>
      <button class="splash-dismiss" id="splash-dismiss" type="button">Open chat</button>
    </div>
  </section>
  <div id="drawer-backdrop" class="drawer-backdrop" hidden></div>
  <aside id="workspace-drawer" class="workspace-drawer" aria-label="Workspace folders" hidden>
    <div class="drawer-heading"><strong>Folders</strong><button id="folder-close" aria-label="Close folders">×</button></div>
    <div class="folder-section-title">Current folder</div>
    <button id="current-folder" class="folder-item current-folder" type="button" data-has-workspace="${Boolean(activeFolder)}" data-name="${currentFolderName}" data-path="${currentFolderPath}" title="${currentFolderPath}">📁 ${currentFolderName}</button>
    <div class="folder-section-title">Recent folders</div>
    <div id="recent-folders"></div>
    <button id="folder-browse" class="folder-browse" type="button">Open Folder…</button>
  </aside>
  <header>
    <div class="brand">
      <button id="sidebar-toggle" class="sidebar-toggle" type="button" aria-label="Show folders" title="Folders">☰</button>
      <img class="brand-mark" src="${iconUri}" alt="" /><strong>NoshahiDevs</strong>
    </div>
    <div class="header-actions">
      <button id="new-chat" title="New chat" aria-label="New chat">+</button>
      <button id="history-toggle" title="Chat history" aria-label="Chat history">◷</button>
      <button id="menu-toggle" title="More actions" aria-label="More actions" aria-expanded="false">⋯</button>
      <div id="header-menu" class="header-menu" hidden>
        <button data-menu-action="settings">Settings…</button>
        <button data-menu-action="clear">Clear Current Chat</button>
        <button data-menu-action="export">Export Chat Markdown</button>
        <button data-menu-action="reload">Reload Agent</button>
      </div>
    </div>
  </header>
  <div id="settings-dialog" class="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" hidden>
    <section class="settings-panel">
      <div class="settings-heading">
        <h2 id="settings-title">NoshahiDevs Settings</h2>
        <button id="settings-close" type="button" aria-label="Close settings">×</button>
      </div>
      <form id="settings-form">
        <label class="settings-field" for="settings-provider">Provider
          <select id="settings-provider" name="provider">
            <option value="ollama">Ollama</option>
            <option value="gemini">Gemini</option>
            <option value="groq">Groq</option>
            <option value="openrouter">OpenRouter</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        <label class="settings-field" for="settings-model">Model
          <input id="settings-model" name="model" type="text" autocomplete="off" required />
        </label>
        <label id="settings-api-key-row" class="settings-field" for="settings-api-key">API key
          <input id="settings-api-key" name="apiKey" type="password" autocomplete="off" placeholder="Saved securely in VS Code" />
        </label>
        <div class="routing-heading"><span>Task routing</span><small>Optional overrides</small></div>
        <label class="settings-field" for="settings-coding-model">Coding & edits
          <input id="settings-coding-model" name="codingModel" type="text" autocomplete="off" placeholder="Uses primary model" />
        </label>
        <label class="settings-field" for="settings-vision-model">Vision
          <input id="settings-vision-model" name="visionModel" type="text" autocomplete="off" placeholder="Uses primary model" />
        </label>
        <label class="settings-field" for="settings-reasoning-model">Reasoning & architecture
          <input id="settings-reasoning-model" name="reasoningModel" type="text" autocomplete="off" placeholder="Uses primary model" />
        </label>
        <div id="ollama-url-row" class="settings-ollama-row" hidden>
          <label class="settings-field" for="ollama-base-url">Ollama Base URL
            <input id="ollama-base-url" name="ollamaBaseUrl" type="url" placeholder="http://localhost:11434" autocomplete="url" />
          </label>
          <button id="test-ollama-connection" class="settings-test-button" type="button">Test Connection</button>
          <div id="ollama-connection-status" class="settings-status" role="status" aria-live="polite"></div>
        </div>
        <div id="settings-message" class="settings-message" role="status" aria-live="polite"></div>
        <div class="settings-actions">
          <button id="settings-cancel" type="button" class="settings-cancel">Cancel</button>
          <button id="settings-save" type="submit" class="settings-save">Save</button>
        </div>
      </form>
    </section>
  </div>
  <aside class="history-drawer" id="history-drawer" hidden>
    <div class="drawer-heading"><strong>Recent chats</strong><button id="history-close" aria-label="Close history">×</button></div>
    <div id="history-list"></div>
  </aside>
  <main id="messages" aria-live="polite">
    <section class="welcome">
      <div class="welcome-icon">✦</div>
      <h1>What are we building?</h1>
      <p>Ask me to explain code, find a bug, or make a change across your project.</p>
      <div class="welcome-hint"><kbd>@</kbd> mention a file <span>·</span> <kbd>Enter</kbd> send</div>
    </section>
  </main>
  <div class="changes-summary" id="changes-summary" hidden></div>
  <div id="image-lightbox" class="image-lightbox" role="dialog" aria-modal="true" aria-label="Image preview" hidden>
    <button id="image-lightbox-close" class="image-lightbox-close" type="button" aria-label="Close image preview" title="Close">×</button>
    <img id="image-lightbox-image" alt="" />
  </div>
  <form id="composer">
    <div class="compose-card">
      <div id="attachment-strip" class="attachment-strip" hidden></div>
      <div id="fileMatches" class="file-matches" role="listbox" aria-label="Context suggestions" hidden></div>
      <textarea id="prompt" rows="1" aria-label="Message NoshahiDevs" placeholder="Ask NoshahiDevs to inspect or fix code..."></textarea>
      <div class="compose-toolbar">
        <div class="compose-controls">
          <div class="picker-anchor">
            <button type="button" id="add-context" class="plus-button" aria-label="Add context" title="Add context">+</button>
            <div id="add-menu" class="add-menu" hidden>
              <button data-attach-kind="file">Attach Files…</button>
              <button data-attach-kind="image">Photos / Images…</button>
              <button data-attach-kind="video">Videos…</button>
              <button data-attach-kind="document">Documents…</button>
              <button data-attach-kind="activeEditor">Active Editor File</button>
              <div class="menu-separator"></div>
              <button data-skill="explain">Add Explain workflow</button>
              <button data-skill="review">Add Review workflow</button>
              <button data-skill="test">Add Test workflow</button>
            </div>
          </div>
          <div class="permission-toggle" role="group" aria-label="Execution permission mode">
            <button type="button" data-permission-mode="manual" class="selected">Manual</button>
            <button type="button" data-permission-mode="auto">Auto</button>
          </div>
        </div>
        <div class="compose-actions">
          <button type="button" id="undo" class="undo-button" title="Revert / Undo" aria-label="Revert or undo" disabled>↶</button>
          <button type="button" id="stop" class="stop-button" aria-label="Stop generating" title="Stop generating" hidden><span aria-hidden="true">■</span></button>
          <button type="submit" id="send" disabled aria-label="Send message" title="Send">Enter</button>
        </div>
      </div>
      <div class="compose-footer"><span class="powered-by">Powered by <a href="https://noshahidevelopersinc.com/" target="_blank" rel="noopener noreferrer">Noshahi Developers Inc.</a></span></div>
    </div>
  </form>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}
