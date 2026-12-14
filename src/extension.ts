import * as vscode from "vscode";
import { SettingsManager } from "./config/settingsManager";
import { SidebarProvider, type SidebarDependencies } from "./ui/sidebarProvider";
import { DiffTools, ProposalContentProvider } from "./tools/diffTools";
import { WorkspaceChanges } from "./tools/workspaceChanges";
import { CheckpointManager } from "./utils/checkpointManager";
import { SessionHistory } from "./utils/sessionHistory";

let sidebarProvider: SidebarProvider | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("NoshahiDevs - AI Coding Agent");
  context.subscriptions.push(output);
  let dependencies: SidebarDependencies | undefined;
  const initializeDependencies = (): SidebarDependencies => {
    if (!dependencies) {
      const settings = new SettingsManager(context.secrets, context.globalState);
      const proposalProvider = new ProposalContentProvider();
      const diffTools = new DiffTools(proposalProvider);
      const checkpoints = new CheckpointManager();
      const changes = new WorkspaceChanges(proposalProvider);
      const sessions = new SessionHistory(context.globalState);
      context.subscriptions.push(
        vscode.workspace.registerTextDocumentContentProvider(
          "noshahidevs-proposal",
          proposalProvider
        )
      );
      dependencies = { settings, diffTools, checkpoints, changes, sessions };
    }
    return dependencies;
  };
  sidebarProvider = new SidebarProvider(
    context.extensionUri,
    context.globalState,
    initializeDependencies,
    output
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SidebarProvider.viewType,
      sidebarProvider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  const reportError = (operation: string, error: unknown): void => {
    const detail =
      error instanceof Error ? error.stack ?? error.message : String(error);
    output.appendLine(`${operation}: ${detail}`);
    console.error(`[NoshahiDevs - AI Coding Agent] ${operation}`, error);
    void vscode.window.showErrorMessage(
      `${operation}. See the NoshahiDevs - AI Coding Agent output channel for details.`
    );
  };
  const runSafely = async (
    operation: string,
    action: () => Promise<unknown>
  ): Promise<void> => {
    try {
      await action();
    } catch (error) {
      reportError(operation, error);
    }
  };

  output.appendLine("Activating extension.");
  try {
    const { settings } = initializeDependencies();

    const openChat = vscode.commands.registerCommand(
      "noshahidevs.openChat",
      () =>
        runSafely("Could not open the AI Coding Agent", async () => {
          await vscode.commands.executeCommand("noshahidevs.chatView.focus");
        })
    );
    const configure = vscode.commands.registerCommand(
      "noshahidevs.configure",
      () =>
        runSafely("Could not configure the AI provider", () =>
          settings.configureProvider()
        )
    );
    const fixCurrentError = vscode.commands.registerCommand(
      "noshahidevs.fixCurrentError",
      () =>
        runSafely("Could not start the error-fixing action", async () => {
          await vscode.commands.executeCommand("noshahidevs.chatView.focus");
          const editor = vscode.window.activeTextEditor;
          if (!editor) {
            void vscode.window.showErrorMessage(
              "Open a file before fixing an error."
            );
            return;
          }
          const relativePath = vscode.workspace.asRelativePath(
            editor.document.uri
          );
          await sidebarProvider?.runAgent(
            `Inspect ${relativePath} and fix the current compiler, linter, or diagnostic error with a precise edit.`
          );
        })
    );
    const undo = vscode.commands.registerCommand(
      "noshahidevs.undoLastAction",
      () =>
        runSafely("Could not undo the last agent action", async () => {
          await sidebarProvider?.undoLast();
        })
    );

    context.subscriptions.push(openChat, configure, fixCurrentError, undo);
    output.appendLine("Extension activated.");
  } catch (error) {
    reportError("Extension activation failed", error);
  }
}

export function deactivate(): void {}
