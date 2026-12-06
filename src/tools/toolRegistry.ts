import { ToolDefinition } from "../agent/llmClient";

export const toolRegistry: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List workspace files, optionally with a glob pattern.",
      parameters: {
        type: "object",
        properties: { pattern: { type: "string" }, limit: { type: "number" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a workspace file using a workspace-relative path.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search workspace text and return matching file and line information.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "preview_edit",
      description: "Prepare a file edit and open an accept/reject diff preview.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
          createIfMissing: { type: "boolean" }
        },
        required: ["path", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_diagnostics",
      description: "Get VS Code compiler, linter, and runtime diagnostics.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "run_terminal",
      description: "Run a terminal command only after explicit user approval.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"]
      }
    }
  }
];
