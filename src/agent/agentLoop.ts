import * as vscode from "vscode";
import { SettingsManager } from "../config/settingsManager";
import { LlmClient, ChatMessage, ToolCall } from "./llmClient";
import { buildSystemPrompt } from "./promptBuilder";
import { toolRegistry } from "../tools/toolRegistry";
import { FileTools } from "../tools/fileTools";
import { DiffTools } from "../tools/diffTools";
import { CheckpointManager } from "../utils/checkpointManager";
import { getDiagnostics } from "../tools/diagnosticsTool";
import { runTerminal } from "../tools/terminalTool";

export type AgentPost = (message: Record<string, unknown>) => void;

export class AgentLoop {
  private readonly fileTools = new FileTools();

  constructor(
    private readonly settings: SettingsManager,
    private readonly diffTools: DiffTools,
    private readonly checkpoints: CheckpointManager,
    private readonly post: AgentPost
  ) {}

  async run(prompt: string): Promise<void> {
    const config = await this.settings.getConfig();
    const llm = new LlmClient(config);
    const messages: ChatMessage[] = [
      { role: "system", content: await buildSystemPrompt(this.fileTools) },
      { role: "user", content: prompt }
    ];

    for (let step = 0; step < 12; step++) {
      const response = await llm.chat(messages, toolRegistry);
      messages.push(response);

      const toolCalls = response.tool_calls ?? [];
      if (toolCalls.length === 0) {
        this.post({
          type: "assistant",
          text: response.content ?? "Task completed."
        });
        return;
      }

      for (const toolCall of toolCalls) {
        let result: string;
        try {
          result = await this.executeTool(toolCall);
        } catch (error) {
          result = error instanceof Error ? error.message : String(error);
        }
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: result
        });
      }
    }

    this.post({
      type: "assistant",
      text: "Stopped after 12 agent steps. Review the latest changes and continue with a new prompt."
    });
  }

  private async executeTool(toolCall: ToolCall): Promise<string> {
    const name = toolCall.function.name;
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(toolCall.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      throw new Error(`Invalid JSON arguments for ${name}.`);
    }

    this.post({ type: "tool", name, args });

    switch (name) {
      case "list_files": {
        const files = await this.fileTools.listFiles(
          typeof args.pattern === "string" ? args.pattern : "**/*",
          typeof args.limit === "number" ? args.limit : 200
        );
        return JSON.stringify(files);
      }
      case "read_file": {
        if (typeof args.path !== "string") {
          throw new Error("read_file requires a string path.");
        }
        return await this.fileTools.readFile(args.path);
      }
      case "search_files": {
        if (typeof args.query !== "string") {
          throw new Error("search_files requires a string query.");
        }
        return JSON.stringify(await this.fileTools.search(args.query));
      }
      case "preview_edit": {
        if (typeof args.path !== "string" || typeof args.content !== "string") {
          throw new Error("preview_edit requires path and content.");
        }
        const uri = this.fileTools.resolve(args.path);
        await this.checkpoints.create([uri]);
        const edit = await this.diffTools.preview(
          uri,
          args.content,
          args.createIfMissing === true
        );
        this.post({
          type: "diff",
          id: edit.id,
          path: vscode.workspace.asRelativePath(uri)
        });
        return `Diff preview opened for ${args.path}. Waiting for accept/reject.`;
      }
      case "get_diagnostics":
        return JSON.stringify(getDiagnostics());
      case "run_terminal": {
        if (typeof args.command !== "string") {
          throw new Error("run_terminal requires a string command.");
        }
        const result = await runTerminal(args.command);
        return JSON.stringify(result);
      }
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }
}
