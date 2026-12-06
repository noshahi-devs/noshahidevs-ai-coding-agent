import * as vscode from "vscode";
import { SettingsManager } from "../config/settingsManager";
import { AgentLoop } from "../agent/agentLoop";
import { DiffTools, ProposalContentProvider } from "../tools/diffTools";
import { CheckpointManager } from "../utils/checkpointManager";
import { FileTools } from "../tools/fileTools";

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "noshahidevs.chatView";
  private view?: vscode.WebviewView;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly settings: SettingsManager,
    private readonly diffTools: DiffTools,
    private readonly checkpoints: CheckpointManager
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")]
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (message) => {
      switch (message.type) {
        case "send":
          await this.runAgent(String(message.text ?? ""));
          break;
        case "configure":
          await this.settings.configureProvider();
          await this.sendStatus();
          break;
        case "searchFiles":
          await this.sendFileMatches(String(message.query ?? ""));
          break;
        case "acceptDiff":
          await this.acceptDiff(String(message.id));
          break;
        case "rejectDiff":
          this.diffTools.reject(String(message.id));
          this.post({ type: "assistant", text: "Proposed edit rejected." });
          break;
        case "undo":
          await this.undoLast();
          break;
      }
    });

    void this.sendStatus();
  }

  async runAgent(prompt: string): Promise<void> {
    if (!prompt.trim()) {
      return;
    }
    this.post({ type: "user", text: prompt });
    this.post({ type: "thinking", active: true });
    try {
      const agent = new AgentLoop(
        this.settings,
        this.diffTools,
        this.checkpoints,
        (message) => this.post(message)
      );
      await agent.run(prompt);
    } catch (error) {
      this.post({
        type: "error",
        text: error instanceof Error ? error.message : String(error)
      });
    } finally {
      this.post({ type: "thinking", active: false });
    }
  }

  post(message: Record<string, unknown>): void {
    void this.view?.webview.postMessage(message);
  }

  async sendStatus(): Promise<void> {
    const config = await this.settings.getConfig();
    this.post({
      type: "status",
      provider: config.provider,
      model: config.model,
      configured: config.provider === "ollama" || Boolean(config.apiKey)
    });
  }

  async sendFileMatches(query: string): Promise<void> {
    const fileTools = new FileTools();
    const files = await fileTools.listFiles(
      query ? `**/*${query}*` : "**/*",
      40
    );
    this.post({ type: "fileMatches", files });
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
    const count = await this.checkpoints.revertLast();
    this.post({
      type: "assistant",
      text: count > 0
        ? `Reverted ${count} file(s) to the previous checkpoint.`
        : "There is no agent checkpoint to revert."
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "main.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "styles.css")
    );
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <link href="${styleUri}" rel="stylesheet" />
  <title>NoshahiDevs AI Coding Agent</title>
</head>
<body>
  <header>
    <div class="brand"><span class="brand-mark">ND</span><strong>NoshahiDevs</strong></div>
    <button id="configure" title="Configure provider" aria-label="Configure provider">⚙</button>
  </header>
  <div class="status" id="status" aria-live="polite"><span class="dot"></span><span>Loading provider...</span></div>
  <main id="messages" aria-live="polite">
    <section class="welcome">
      <div class="welcome-icon">✦</div>
      <h1>What are we building?</h1>
      <p>Ask me to explain code, find a bug, or make a change across your project.</p>
      <div class="welcome-hint"><kbd>@</kbd> mention a file <span>·</span> <kbd>Enter</kbd> send</div>
    </section>
  </main>
  <div id="fileMatches" class="file-matches"></div>
  <form id="composer">
    <textarea id="prompt" rows="3" aria-label="Message NoshahiDevs" placeholder="Ask NoshahiDevs to inspect or fix code..."></textarea>
    <div class="actions">
      <button type="button" id="undo" class="secondary">Undo</button>
      <button type="submit" id="send">Run Agent</button>
    </div>
  </form>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}
