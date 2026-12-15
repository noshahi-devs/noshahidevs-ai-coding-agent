import * as vscode from "vscode";
import { ToolDefinition } from "../agent/llmClient";

export interface McpServerConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export class McpManager {
  private readonly clients: Array<{
    serverName: string;
    client: any;
  }> = [];

  async discover(): Promise<{ tools: ToolDefinition[]; serverCount: number }> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) return { tools: [], serverCount: 0 };
    let raw: Uint8Array;
    try {
      raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, ".noshahidevs", "mcp.json"));
    } catch {
      return { tools: [], serverCount: 0 };
    }
    let config: { servers?: Record<string, McpServerConfig> };
    try {
      config = JSON.parse(Buffer.from(raw).toString("utf8"));
    } catch {
      return { tools: [], serverCount: 0 };
    }
    const tools: ToolDefinition[] = [];
    for (const [serverName, server] of Object.entries(config.servers ?? {})) {
      try {
        const sdk = await import("@modelcontextprotocol/sdk/client/index.js");
        const stdio = await import("@modelcontextprotocol/sdk/client/stdio.js");
        const client = new sdk.Client({ name: "noshahidevs-ai-coding-agent", version: "0.0.1" });
        const transport = new stdio.StdioClientTransport({
          command: server.command,
          args: server.args ?? [],
          env: server.env
        });
        await client.connect(transport);
        const result = await client.listTools();
        for (const tool of result.tools ?? []) {
          tools.push({
            type: "function",
            function: {
              name: `mcp_${serverName}_${tool.name}`.replace(/[^a-zA-Z0-9_-]/g, "_"),
              description: tool.description ?? `MCP tool ${tool.name} from ${serverName}`,
              parameters: (tool.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>
            }
          });
        }
        this.clients.push({ serverName, client });
      } catch {
        // An unavailable MCP server must not block the workspace agent.
      }
    }
    return { tools, serverCount: this.clients.length };
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const match = /^mcp_(.+?)_(.+)$/.exec(name);
    if (!match) throw new Error(`Unknown MCP tool: ${name}`);
    const [, serverName, exposedName] = match;
    const entry = this.clients.find((item) => item.serverName === serverName);
    if (!entry) throw new Error(`MCP server "${serverName}" is not connected.`);
    const originalTools = await entry.client.listTools();
    const original = (originalTools.tools ?? []).find((tool: { name: string }) =>
      tool.name.replace(/[^a-zA-Z0-9_-]/g, "_") === exposedName
    );
    if (!original) throw new Error(`MCP tool "${exposedName}" is unavailable.`);
    const result = await entry.client.callTool({ name: original.name, arguments: args });
    return JSON.stringify(result.content ?? result);
  }
}
