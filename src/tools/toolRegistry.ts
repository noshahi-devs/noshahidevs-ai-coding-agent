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
      name: "web_search",
      description: "Search the public web for current information and return the top result titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "The search query." },
          limit: { type: "number", description: "Maximum results to return, from 1 to 10." }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "fetch_url",
      description: "Inspect readable public webpages. For YouTube watch, Shorts, or youtu.be links, retrieve public title, creator, thumbnail, and description metadata only; video/audio is not streamed.",
      parameters: {
        type: "object",
        properties: { url: { type: "string", description: "A complete public http:// or https:// URL." } },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "inspect_webpage",
      description: "Open a local or public webpage in a headless browser and capture screenshot, DOM/CSS, console, and failed-network summaries.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "A complete HTTP or HTTPS URL." },
          selector: { type: "string", description: "Optional CSS selector to inspect." }
        },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or replace a file inside the active workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" }
        },
        required: ["path", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace one exact text occurrence inside a workspace file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          oldText: { type: "string" },
          newText: { type: "string" }
        },
        required: ["path", "oldText", "newText"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a file inside the active workspace.",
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
      name: "preview_edit",
      description: "Legacy alias for write_file; use write_file for new calls.",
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
      name: "inspect_db_schema",
      description: "Inspect configured SQLite/Postgres/SQL Server database schema in strict read-only mode.",
      parameters: {
        type: "object",
        properties: {
          table: { type: "string", description: "Optional table name filter." }
        },
        required: []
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
      name: "run_command",
      description: "Run a command in the active workspace after permission checks.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "run_terminal",
      description: "Legacy alias for run_command.",
      parameters: {
        type: "object",
        properties: { command: { type: "string" } },
        required: ["command"]
      }
    }
  }
];
