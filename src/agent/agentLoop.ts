import * as vscode from "vscode";
import { SettingsManager } from "../config/settingsManager";
import { ChatContentPart, ChatMessage, LlmClient, parseToolCallFallback, ToolCall } from "./llmClient";
import { selectModelRoute } from "./modelRouter";
import { buildSystemPrompt } from "./promptBuilder";
import { toolRegistry } from "../tools/toolRegistry";
import { FileTools } from "../tools/fileTools";
import { DiffTools } from "../tools/diffTools";
import { CheckpointManager } from "../utils/checkpointManager";
import { getDiagnostics, getDiagnosticsForPath } from "../tools/diagnosticsTool";
import { replaceExactText } from "../tools/editPatch";
import { runTerminal } from "../tools/terminalTool";
import { WorkspaceChanges } from "../tools/workspaceChanges";
import { formatToolResultForModel, markToolCallSeen } from "./agentLoopHelpers";
import { fetchPublicUrl } from "../tools/fetchUrl";
import { searchPublicWeb } from "../tools/webSearch";
import { inspectWebpage } from "../tools/inspectWebpage";
import { formatSchemaSummary, inspectSqliteSchema } from "../tools/dbSchemaTool";
import { McpManager } from "../tools/mcpManager";

const repeatedToolCallFeedback =
  "You already ran this exact search/tool. Do NOT call any more tools. Provide your final answer to the user now.";

export type AgentPost = (message: Record<string, unknown>) => void;

export interface ToolApprovalRequest {
  kind: "write" | "command" | "network";
  title: string;
  detail: string;
  command?: string;
}

export class AgentLoop {
  private readonly fileTools = new FileTools();
  private readonly selfHealRetries = new Map<string, number>();
  private readonly mcp = new McpManager();

  constructor(
    private readonly settings: SettingsManager,
    private readonly diffTools: DiffTools,
    private readonly checkpoints: CheckpointManager,
    private readonly post: AgentPost,
    private readonly changes: WorkspaceChanges,
    private readonly authorize: (request: ToolApprovalRequest) => Promise<boolean>,
    private readonly signal: AbortSignal
  ) {}

  async run(prompt: string, imageDataUrls: string[] = []): Promise<void> {
    const config = await this.settings.getConfig();
    const llm = new LlmClient(config);
    const selectedRoute = selectModelRoute(prompt, imageDataUrls.length > 0, config);
    let activeRouteModel = selectedRoute.model;
    const mcpTools = await this.mcp.discover();
    const agentTools = [...toolRegistry, ...mcpTools.tools];
    const userContent: string | ChatContentPart[] = imageDataUrls.length
      ? [
          { type: "text", text: prompt },
          ...imageDataUrls.map((url): ChatContentPart => ({
            type: "image_url",
            image_url: { url }
          }))
        ]
      : prompt;
    const messages: ChatMessage[] = [
      { role: "system", content: await buildSystemPrompt(this.fileTools) },
      { role: "user", content: userContent }
    ];
    this.post({ type: "activity", text: `Routing: ${selectedRoute.route}` });
    if (mcpTools.serverCount > 0) {
      this.post({ type: "activity", text: `MCP: ${mcpTools.serverCount} server${mcpTools.serverCount === 1 ? "" : "s"} connected` });
    }
    const seenToolCalls = new Set<string>();
    let forceFinalResponse = false;
    let forcedFinalFeedback = repeatedToolCallFeedback;
    let completedTool = false;
    let failedNetworkRequest: { description: string; error: string } | undefined;

    for (let step = 0; step < 13; step++) {
      this.throwIfStopped();
      const streamId = `agent-${Date.now()}-${step}`;
      if (completedTool) {
        this.post({ type: "activity", text: "Analyzing..." });
      }
      const response = await llm.chat(
        messages,
        forceFinalResponse ? [] : agentTools,
        this.signal,
        (text) => this.post({ type: "assistantDelta", id: streamId, text }),
        activeRouteModel
      );
      messages.push(response);

      const toolCalls = response.tool_calls ?? [];
      if (forceFinalResponse) {
        const content = this.getTextContent(response.content).trim();
        const finalText = content && parseToolCallFallback(content).length === 0
          ? content
          : "I stopped a repeated tool call to avoid doing the same work again. Please review the results above and tell me what you would like me to do next.";
        this.post({
          type: "assistant",
          id: streamId,
          text: this.replaceNetworkRefusal(finalText, failedNetworkRequest)
        });
        return;
      }
      if (step >= 12 && toolCalls.length > 0) {
        this.post({
          type: "assistant",
          id: streamId,
          text: "I stopped after 12 tool rounds to avoid getting stuck. Please review the results above and tell me how you would like to continue."
        });
        return;
      }
      if (toolCalls.length === 0) {
        if (completedTool) this.post({ type: "activity", text: "Wrapping up..." });
        this.post({
          type: "assistant",
          id: streamId,
          text: this.replaceNetworkRefusal(this.getTextContent(response.content) || "Task completed.", failedNetworkRequest)
        });
        return;
      }
      const responseText = this.getTextContent(response.content);
      if (
        responseText.trim() &&
        parseToolCallFallback(responseText).length === 0
      ) {
        this.post({
          type: "assistant",
          id: streamId,
          text: this.replaceNetworkRefusal(responseText)
        });
      }

      let duplicateDetected = false;
      for (const toolCall of toolCalls) {
        this.throwIfStopped();
        const toolArgs = this.getSafeToolCallArguments(toolCall);
        this.post({ type: "activity", text: this.getToolActivity(toolCall.function.name) });
        const webpageUrl = toolCall.function.name === "fetch_url" &&
          typeof toolArgs.url === "string" ? toolArgs.url : undefined;
        const isWebSearch = toolCall.function.name === "web_search";
        let result: string;
        let success = true;
        this.post({
          type: "tool",
          id: toolCall.id,
          name: toolCall.function.name,
          args: toolArgs
        });
        if (duplicateDetected) {
          result = "Not run because a repeated tool call was detected.";
          success = false;
        } else if (forceFinalResponse) {
          result = "Not run because the webpage could not be retrieved. The final answer will explain the limitation.";
          success = false;
        } else if (markToolCallSeen(seenToolCalls, toolCall)) {
          duplicateDetected = true;
          result = repeatedToolCallFeedback;
          success = false;
        } else {
          try {
            result = await this.executeTool(toolCall);
            if (toolCall.function.name === "inspect_webpage") {
              try {
                const inspection = JSON.parse(result) as { screenshotDataUrl?: string };
                if (inspection.screenshotDataUrl) {
                  activeRouteModel = config.visionModel || config.model;
                  this.post({ type: "activity", text: "Routing: Vision" });
                  messages.push({
                    role: "user",
                    content: [
                      { type: "text", text: "Analyze this captured webpage screenshot for the requested UI layout and CSS fixes." },
                      {
                        type: "image_url",
                        image_url: { url: inspection.screenshotDataUrl }
                      }
                    ]
                  });
                }
              } catch {
                // Inspection results are already valid JSON; keep the fallback if parsing fails.
              }
            }
            if (/^(?:Write|Deletion|Command) rejected/.test(result)) {
              success = false;
            }
          } catch (error) {
            result = error instanceof Error ? error.message : String(error);
            success = false;
            if (webpageUrl || isWebSearch) {
              const description = webpageUrl
                ? `the URL ${webpageUrl}`
                : `the web search for "${String(toolArgs.query ?? "")}"`;
              failedNetworkRequest = { description, error: result };
              forceFinalResponse = true;
              forcedFinalFeedback = webpageUrl
                ? `Could not retrieve ${webpageUrl}: ${result}. Do NOT search local workspace files for this URL or its title. Explain this limitation naturally and offer to review pasted text, code, or HTML.`
                : `The web search failed: ${result}. Do NOT search local workspace files as a substitute for public web search. Explain this limitation naturally.`;
            }
          }
        }
        this.post({
          type: "toolResult",
          id: toolCall.id,
          success,
          undoable: ["preview_edit", "write_file", "edit_file", "delete_file", "run_terminal", "run_command"]
            .includes(toolCall.function.name) && success,
          result: formatToolResultForModel(result)
        });
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: formatToolResultForModel(result)
        });
        completedTool = true;
      }
      if (duplicateDetected || forceFinalResponse) {
        forceFinalResponse = true;
        messages.push({ role: "system", content: forcedFinalFeedback });
      }
    }

    this.post({
      type: "assistant",
      text:       "I stopped after 12 tool rounds to avoid getting stuck. Please review the results above and tell me how you would like to continue."
    });
  }

  private getToolActivity(name: string): string {
    if (name === "list_files" || name === "read_file" || name === "search_files") {
      return "Inspecting workspace...";
    }
    if (name === "fetch_url") return "Inspecting URL...";
    if (name === "inspect_webpage") return "Capturing UI screenshot & DOM...";
    if (name === "web_search") return "Searching the web...";
    if (name === "run_command" || name === "run_terminal") return "Running command...";
    if (name === "get_diagnostics") return "Checking diagnostics...";
    if (name === "inspect_db_schema") return "Inspecting database schema...";
    if (name === "write_file" || name === "edit_file" || name === "preview_edit" || name === "delete_file") {
      return "Updating files...";
    }
    return "Working...";
  }

  private replaceNetworkRefusal(
    response: string,
    failedRequest?: { description: string; error: string }
  ): string {
    const cannedRefusal = /i['’]?m sorry,?\s+but\s+i\s+(?:can['’]?t|cannot)\s+assist with that request\.?/gi;
    if (!cannedRefusal.test(response)) return response;
    cannedRefusal.lastIndex = 0;
    const replacement = failedRequest
      ? `I couldn't complete ${failedRequest.description}: ${failedRequest.error} Please try again, provide another public source, or paste the relevant text here.`
      : "I can't help with that request as phrased. If you share your goal, I can suggest a safe alternative.";
    return response.replace(cannedRefusal, replacement);
  }

  private getSafeToolCallArguments(toolCall: ToolCall): Record<string, unknown> {
    try {
      return this.getToolCallArguments(toolCall);
    } catch {
      return {};
    }
  }

  private async executeTool(toolCall: ToolCall): Promise<string> {
    const name = toolCall.function.name;
    const args = this.getToolCallArguments(toolCall);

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
        return await this.writeFile(args.path, args.content, true);
      }
      case "write_file": {
        if (typeof args.path !== "string" || typeof args.content !== "string") {
          throw new Error("write_file requires path and content.");
        }
        return await this.writeFile(args.path, args.content, true);
      }
      case "edit_file": {
        if (
          typeof args.path !== "string" ||
          typeof args.oldText !== "string" ||
          typeof args.newText !== "string"
        ) {
          throw new Error("edit_file requires path, oldText, and newText.");
        }
        const uri = this.fileTools.resolve(args.path);
        const document = await vscode.workspace.openTextDocument(uri);
        const current = document.getText();
        const updated = replaceExactText(current, args.oldText, args.newText, args.path);
        return await this.writeFile(args.path, updated, false);
      }
      case "inspect_db_schema": {
        const configuration = vscode.workspace.getConfiguration("noshahidevs");
        const database = configuration.get<{ type?: string; sqlitePath?: string }>("database", {});
        if (database.type && database.type !== "sqlite") {
          return JSON.stringify({
            supported: false,
            message: `${database.type} schema inspection requires its connection settings. PostgreSQL and SQL Server support will use environment/VS Code connection values in the next step.`,
            readOnly: true
          });
        }
        if (!database.sqlitePath) {
          throw new Error("Configure noshahidevs.database.sqlitePath in VS Code Settings.");
        }
        const uri = this.fileTools.resolve(database.sqlitePath);
        const schema = await inspectSqliteSchema(uri.fsPath);
        return formatSchemaSummary(schema);
      }
      case "delete_file": {
        if (typeof args.path !== "string") {
          throw new Error("delete_file requires a string path.");
        }
        const uri = this.fileTools.resolve(args.path);
        const approved = await this.authorize({
          kind: "write",
          title: `Delete ${args.path}`,
          detail: "Delete this workspace file."
        });
        if (!approved) {
          return `Deletion rejected for ${args.path}.`;
        }
        await this.changes.delete(uri);
        this.publishChanges();
        return `Deleted ${args.path}.`;
      }
      case "get_diagnostics":
        return JSON.stringify(getDiagnostics());
      case "inspect_webpage": {
        if (typeof args.url !== "string") {
          throw new Error("inspect_webpage requires a URL string.");
        }
        const approved = await this.authorize({
          kind: "network",
          title: "Inspect live webpage",
          detail: args.url
        });
        if (!approved) throw new Error(`Webpage inspection was not approved for ${args.url}.`);
        const result = await inspectWebpage(
          args.url,
          this.signal,
          typeof args.selector === "string" ? args.selector : undefined
        );
        return JSON.stringify(result);
      }
      case "fetch_url": {
        if (typeof args.url !== "string") {
          throw new Error("fetch_url requires a public URL string.");
        }
        const approved = await this.authorize({
          kind: "network",
          title: "Fetch public webpage",
          detail: args.url
        });
        if (!approved) throw new Error(`Webpage fetch was not approved for ${args.url}.`);
        return await fetchPublicUrl(args.url, this.signal);
      }
      case "web_search": {
        if (typeof args.query !== "string") {
          throw new Error("web_search requires a string query.");
        }
        const approved = await this.authorize({
          kind: "network",
          title: "Search the public web",
          detail: args.query
        });
        if (!approved) throw new Error("Web search was not approved.");
        return await searchPublicWeb(
          args.query,
          typeof args.limit === "number" ? args.limit : 8,
          this.signal
        );
      }
      case "run_terminal":
      case "run_command": {
        if (typeof args.command !== "string") {
          throw new Error("run_command requires a string command.");
        }
        const approved = await this.authorize({
          kind: "command",
          title: "Run workspace command",
          detail: args.command,
          command: args.command
        });
        if (!approved) {
          return "Command rejected by the user.";
        }
        const snapshot = await this.changes.captureWorkspaceSnapshot();
        try {
          const result = await runTerminal(args.command, this.signal);
          return JSON.stringify(result);
        } finally {
          await this.changes.recordWorkspaceChanges(snapshot);
          this.publishChanges();
        }
      }
      default:
        if (name.startsWith("mcp_")) {
          const approved = await this.authorize({
            kind: "command",
            title: "Run MCP tool",
            detail: `${name}\n${JSON.stringify(args)}`
          });
          if (!approved) return `MCP tool rejected: ${name}.`;
          return await this.mcp.callTool(name, args);
        }
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  private getToolCallArguments(toolCall: ToolCall): Record<string, unknown> {
    try {
      const args: unknown = JSON.parse(toolCall.function.arguments || "{}");
      if (!args || typeof args !== "object" || Array.isArray(args)) {
        throw new Error("Tool arguments must be a JSON object.");
      }
      return args as Record<string, unknown>;
    } catch (error) {
      throw new Error(
        error instanceof Error && error.message === "Tool arguments must be a JSON object."
          ? error.message
          : `Invalid JSON arguments for ${toolCall.function.name}.`
      );
    }
  }

  private async writeFile(
    path: string,
    content: string,
    createIfMissing: boolean
  ): Promise<string> {
    const uri = this.fileTools.resolve(path);
    const approved = await this.authorize({
      kind: "write",
      title: `Write ${path}`,
      detail: content
    });
    if (!approved) {
      return `Write rejected for ${path}.`;
    }
    await this.changes.write(uri, content, createIfMissing);
    this.publishChanges();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const errors = getDiagnosticsForPath(path).filter((item) => item.severity === "Error");
    if (errors.length === 0) {
      this.selfHealRetries.delete(path);
      return `Updated ${path}. Diagnostics: 0 errors.`;
    }
    const retryCount = (this.selfHealRetries.get(path) ?? 0) + 1;
    this.selfHealRetries.set(path, retryCount);
    const capped = retryCount >= 3;
    const details = errors
      .slice(0, 20)
      .map((item) => `Line ${item.line}: ${item.message}`)
      .join("\n");
    return capped
      ? `Updated ${path}. Diagnostics found ${errors.length} error(s) after 3 self-heal attempts; stop retrying this file:\n${details}`
      : `Updated ${path}. Diagnostics found ${errors.length} error(s). Fix these exact errors before finishing:\n${details}`;
  }

  private publishChanges(): void {
    const changes = this.changes.list();
    this.post({
      type: "changes",
      changes: changes.map(({ path, added, removed }) => ({ path, added, removed })),
      added: changes.reduce((total, change) => total + change.added, 0),
      removed: changes.reduce((total, change) => total + change.removed, 0)
    });
  }

  private throwIfStopped(): void {
    if (this.signal.aborted) {
      throw new Error("Generation stopped.");
    }
  }

  private getTextContent(content: string | ChatContentPart[] | null): string {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    return content
      .filter((part): part is { type: "text"; text: string } => part.type === "text")
      .map((part) => part.text)
      .join("");
  }
}
