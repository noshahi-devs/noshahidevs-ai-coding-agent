import * as vscode from "vscode";
import { SettingsManager } from "./config/settingsManager";
import { SidebarProvider } from "./ui/sidebarProvider";
import { DiffTools, ProposalContentProvider } from "./tools/diffTools";
import { CheckpointManager } from "./utils/checkpointManager";

let sidebarProvider: SidebarProvider | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const settings = new SettingsManager(context.secrets);
  const proposalProvider = new ProposalContentProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(
      "noshahidevs-proposal",
      proposalProvider
    )
  );
  const diffTools = new DiffTools(proposalProvider);
  const checkpoints = new CheckpointManager();
  sidebarProvider = new SidebarProvider(
    context.extensionUri,
    settings,
    diffTools,
    checkpoints
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      SidebarProvider.viewType,
      sidebarProvider
    )
  );

  const openChat = vscode.commands.registerCommand(
    "noshahidevs.openChat",
    () => {
      void vscode.commands.executeCommand("noshahidevs.chatView.focus");
    }
  );
  const configure = vscode.commands.registerCommand(
    "noshahidevs.configure",
    () => settings.configureProvider()
  );
  const fixCurrentError = vscode.commands.registerCommand(
    "noshahidevs.fixCurrentError",
    async () => {
      await vscode.commands.executeCommand("noshahidevs.chatView.focus");
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage("Open a file before fixing an error.");
        return;
      }
      const relativePath = vscode.workspace.asRelativePath(editor.document.uri);
      await sidebarProvider?.runAgent(
        `Inspect ${relativePath} and fix the current compiler, linter, or diagnostic error with a precise edit.`
      );
    }
  );
  const undo = vscode.commands.registerCommand(
    "noshahidevs.undoLastAction",
    () => sidebarProvider?.undoLast()
  );

  context.subscriptions.push(openChat, configure, fixCurrentError, undo);
}

export function deactivate(): void {}
