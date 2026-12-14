<div align="center">
  <img src="media/icon.png" alt="NoshahiDevs - AI Coding Agent" width="128" height="128" />
  <h1>NoshahiDevs - AI Coding Agent</h1>
  <p><strong>Autonomous AI Coding Agent for Visual Studio Code — Edit Multi-File Codebases, Auto-Fix Bugs, and Run Terminal Workflows Directly Inside Your Editor.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/VS%20Code-1.90%2B-F5A623?style=flat-square&logo=visualstudiocode&logoColor=white" alt="VS Code Version" />
    <img src="https://img.shields.io/badge/License-MIT-2B2B2B?style=flat-square" alt="License" />
    <img src="https://img.shields.io/badge/Built%20By-NoshahiDevs-CC1100?style=flat-square" alt="Built By NoshahiDevs" />
  </p>
</div>

---

## Overview

**NoshahiDevs - AI Coding Agent** brings full autonomous coding assistance into Visual Studio Code. Unlike basic autocomplete tools, it understands your entire workspace, reads compiler/runtime diagnostics, edits multiple files simultaneously with clean diff previews, and executes terminal commands to verify fixes.

---

## Key Features

- **Full Codebase Context:** Reads project structure, dependencies, and active editor files to make context-aware changes across Angular, C#/.NET, TypeScript, Python, React, and SQL projects.
- **Autonomous Multi-File Editing:** Creates, updates, and refactors multiple files in a single task with native VS Code inline diff previews (**Accept / Reject** per file).
- **Auto Bug-Fix & Diagnostics Loop:** Automatically reads VS Code error diagnostics and terminal stack traces, locates root causes, and applies verified patches.
- **Safe Terminal Command Execution:** Runs build, lint, and test commands (`npm run build`, `dotnet test`, etc.) with user approval and iterates automatically if errors occur.
- **Readable Chat Responses:** Formats assistant Markdown including bold text, headings, lists, inline/code blocks, and tables.
- **Public Web Research:** Searches the web for current information and extracts readable text and page metadata from public URLs. YouTube links provide public title, creator, thumbnail, and description metadata; playback and audio are not streamed.
- **Modern Agent Workspace:** Browse recent folders and chats, attach files or the active editor, use `@` suggestions for files, folders, symbols, and workflows, and follow streamed responses with collapsible tool output.
- **Reviewable Changes:** Inspect agent file changes in VS Code diffs, keep or revert individual files, save all, or reject all. Manual approval is the default; Auto mode runs file changes and the supported safe command set without prompts.
- **Flexible AI Provider Support (BYOK & Free APIs):** Connect your own API key from **Google Gemini (Free Tier)**, **Groq Cloud (Free Tier)**, **OpenRouter**, **OpenAI**, or local **Ollama** models.

---

## Quick Setup

1. **Install the Extension:** Search for **`NoshahiDevs - AI Coding Agent`** in the VS Code Extensions Marketplace and click **Install**.
2. **Open the Agent Sidebar:** Click the **NoshahiDevs (`ND`)** icon in the VS Code Activity Bar on the left.
3. **Use the default local model (no API key):** Install and start [Ollama](https://ollama.com/download), then run `ollama pull qwen2.5-coder:1.5b`. The extension defaults to Ollama at `http://localhost:11434` using `qwen2.5-coder:1.5b`.
4. **Optional cloud provider:**
   - Open the **⋯** menu in the NoshahiDevs sidebar and choose **Settings** to configure the provider/API key, model, or Ollama base URL.
   - Select **Gemini**, **Groq**, or **OpenRouter** and enter its API key if you prefer a cloud model.
5. **Start Coding:** Type a prompt such as:
   > *"Check the authentication service and fix the 401 token refresh bug across the interceptor and login component."*

---

## Supported Free & Paid Providers

| Provider | Recommended Models | Free Tier Available |
| :--- | :--- | :--- |
| **Google AI Studio (Gemini)** | `gemini-2.5-flash`, `gemini-2.5-pro` | Yes |
| **Groq Cloud** | Select from models returned for your API key during provider setup | Free limits and model access depend on the Groq account |
| **OpenRouter** | `deepseek/deepseek-chat:free`, `qwen/qwen-2.5-coder-32b-instruct:free` | Yes |
| **Ollama (Local)** | `qwen2.5-coder`, `deepseek-coder-v2` | 100% Free & Offline |

When configuring Groq, the extension queries Groq's models endpoint with your key and lets you choose from the models returned for that account. Model availability and free-tier limits depend on your Groq account; check the Groq console for current quotas.

---

## Extension Settings

This extension contributes the following settings under `noshahidevs`:

- `noshahidevs.provider`: Choose AI provider (`gemini`, `groq`, `openrouter`, `ollama`).
- Provider API keys are entered through the **⋯ → Settings** flow and stored securely in VS Code Secret Storage.
- `noshahidevs.model`: Model identifier to use for agent tasks.
- `noshahidevs.baseUrl`: Custom OpenAI-compatible endpoint URL.
- `noshahidevs.autoApproveReads`: Automatically allow the agent to read workspace files without prompting.

---

## Feedback & Support

Built and maintained by **NoshahiDevs**.  
For bug reports, feature requests, or contributions, please open an issue on our [GitHub Repository](https://github.com/noshahi-devs/noshahidevs-ai-coding-agent).

---

## Development Status

The repository includes the provider configuration, branded sidebar, OpenAI-compatible agent loop, workspace file tools, diagnostics, terminal approval, multi-file diff preview, checkpoints, unit tests, esbuild bundling, and VSIX publishing instructions.

Manual steps remain: enter API keys, add the 128x128 PNG Marketplace icon, complete live testing, create a Marketplace PAT/publisher, and run `npx vsce publish`. See [PUBLISHING.md](PUBLISHING.md).

Licensed under the [MIT License](LICENSE).