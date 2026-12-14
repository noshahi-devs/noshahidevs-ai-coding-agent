# NoshahiDevs – AI Coding Agent (VS Code Extension)
**Complete A-to-Z Engineering, Architecture, Testing & Publishing Blueprint**

---

## 1. Free AI APIs Setup & Integration Guide (Zero Cost Brain)

Apni extension ko Codex jaisa powerful banane ke liye aapko khud ka AI model train karne ki zaroorat nahi hai. Hum **OpenAI-Compatible REST API Architecture** use karenge, jisse aap bina code badle sirf `Base URL`, `API Key`, aur `Model Name` change karke niche di gayi **Free APIs** chala sakte hain:

### Top 4 Free API Providers (Coding & Tool-Calling ke liye)

1. **Google AI Studio (Gemini 2.5 Flash / Pro)** – *Recommended Primary*
   * **Link:** `aistudio.google.com`
   * **Kaise Hasil Karein:** Google account se login karein -> **"Get API key"** -> **"Create API key in new project"** (Koi credit card nahi chahiye).
   * **OpenAI-Compatible Endpoint:** `https://generativelanguage.googleapis.com/v1beta/openai/`
   * **Kyun Best Hai:** Massive context window (poore Angular/.NET project ki multiple files ek saath padh sakta hai) aur Function/Tool Calling bilkul accurate hai.

2. **Groq Cloud (Llama 3.3 70B / Qwen 2.5 Coder 32B)** – *Ultra-Fast Speed*
   * **Link:** `console.groq.com`
   * **Kaise Hasil Karein:** Sign up -> **"API Keys"** -> **"Create API Key"**.
   * **OpenAI-Compatible Endpoint:** `https://api.groq.com/openai/v1`
   * **Kyun Best Hai:** Palak jhapakte hi code generate karta hai. Real-time autocomplete aur quick bug fixes ke liye ideal hai.

3. **OpenRouter (DeepSeek V3 / Qwen Coder Free Tiers)**
   * **Link:** `openrouter.ai`
   * **Kaise Hasil Karein:** Sign up -> **"Keys"** -> **"Create Key"**.
   * **OpenAI-Compatible Endpoint:** `https://openrouter.ai/api/v1`
   * **Usage:** Models ke aage `:free` laga kar use karein (maslan `deepseek/deepseek-chat-v3-0324:free` ya `qwen/qwen-2.5-coder-32b-instruct:free`).

4. **GitHub Models (GPT-4o / Llama 3.3 / DeepSeek)**
   * **Link:** `github.com/marketplace/models`
   * **Kaise Hasil Karein:** Apne GitHub account ki Settings -> Developer Settings -> Personal Access Token (PAT) banayein.
   * **OpenAI-Compatible Endpoint:** `https://models.inference.ai.azure.com`

### Extension Mein API Kaise Use Hogi? (BYOK Architecture)
* Hum **BYOK (Bring Your Own Key)** model rakhenge.
* Extension ki settings (`contributes.configuration` in `package.json`) mein 3 fields hongi:
  1. `noshahidevs.provider`: Dropdown (`Gemini Free`, `Groq Free`, `OpenRouter Free`, `GitHub Models`, `Ollama Local`)
  2. `noshahidevs.apiKey`: Secret storage (`context.secrets.store`) mein encrypted save hogi.
  3. `noshahidevs.modelName`: Default model name.
* **Fayda:** Jab aap extension publish karenge toh har user apni free API key dalega—aap par koi server cost nahi aayegi.

---

## 2. Brand Identity & UI Color System (NoshahiDevs Theme)

Aapki extension ka UI aur Marketplace page ek premium, high-contrast tech look dega:

* **Primary Brand Color (`#F5A623` / `#F7941D`):**
  * Chat panel ka **"Send / Run Agent"** button, **"Accept Changes"** CTA, active file badges, aur logo highlights.
* **Dark Base (`#2B2B2B` / `#1E1E1E`):**
  * Sidebar chat panel ka main dark-mode background (`#1E1E1E`), code blocks aur message cards (`#2B2B2B`), aur Marketplace banner background.
* **Secondary Accent (`#CC1100`):**
  * Sirf critical indicators par—jaise **"Reject Edit"** button hover, terminal error badge, ya agent stop/abort button.
* **Soft Tint (`#FFF8EE` / `#FEF3E2`):**
  * Light-mode VS Code themes ke liye message cards, hover states, aur subtle borders.

---

## 3. Step 1: Git Repository & Folder Structure Setup

Ek professional full-stack developer ki tarah clean repository aur modular architecture se start karein:

### 3.1 Git & Local Project Initialization
1. GitHub par naya repository banayein: `noshahidevs-ai-coding-agent` (Public ya Private).
2. Apne local system par terminal kholein aur tools install karein:
   ```bash
   npm install -g yo generator-code @vscode/vsce typescript
   ```
3. Extension scaffold generate karein:
   ```bash
   yo code
   ```
   * **What type of extension?** -> `New Extension (TypeScript)`
   * **Name:** `NoshahiDevs - AI Coding Agent`
   * **Identifier:** `noshahidevs-coding-agent`
   * **Description:** `Autonomous AI Coding Agent for full-stack development, multi-file editing, and automated bug fixing.`
   * **Initialize a git repository?** -> `Yes`
   * **Bundler:** -> `esbuild` (Fast compilation aur chota `.vsix` bundle size)
4. GitHub remote connect karein:
   ```bash
   cd noshahidevs-coding-agent
   git remote add origin https://github.com/<your-username>/noshahidevs-ai-coding-agent.git
   git branch -M main
   git push -u origin main
   ```

### 3.2 Recommended Folder Architecture
Apne project ko clean layers mein divide karein (bilkul C#/.NET Clean Architecture ki tarah):

```text
noshahidevs-coding-agent/
├── media/                          # Branding assets & Webview UI
│   ├── icon.png                    # 128x128 Logo (#F5A623 + #1E1E1E)
│   ├── sidebar-icon.svg            # Monochrome SVG for VS Code Activity Bar
│   ├── main.js                     # Webview frontend logic (Chat, Diffs, @mentions)
│   └── styles.css                  # NoshahiDevs Color System CSS
├── src/
│   ├── extension.ts                # Entry point (activate / deactivate)
│   ├── config/
│   │   └── settingsManager.ts      # API Key (SecretStorage) & Provider config
│   ├── agent/
│   │   ├── agentLoop.ts            # Core Codex-style autonomous reasoning loop
│   │   ├── promptBuilder.ts        # System prompts + Workspace context injection
│   │   └── llmClient.ts            # OpenAI-compatible streaming & tool-calling client
│   ├── tools/                      # Agent ke haath-paon (Function Calling Tools)
│   │   ├── toolRegistry.ts         # Tools schema definition for LLM
│   │   ├── fileTools.ts            # readFile, writeFile, listFiles, searchInFiles
│   │   ├── diffTools.ts            # Inline Diff preview & WorkspaceEdit apply/revert
│   │   ├── diagnosticsTool.ts      # VS Code Problems tab (compiler/linter errors) reader
│   │   └── terminalTool.ts         # Safe command execution (dotnet build, ng test, npm)
│   ├── ui/
│   │   └── sidebarProvider.ts      # WebviewViewProvider (Sidebar Chat Panel)
│   └── utils/
│       └── checkpointManager.ts    # File snapshots for 1-click Undo/Revert
├── package.json                    # Commands, Menus, Settings, Marketplace metadata
├── tsconfig.json
├── README.md                       # Marketplace landing page documentation
└── CHANGELOG.md                    # Version history
```

---

## 4. Step 2: Core Coding Concepts (100% Codex Ki Tarah Kaise Kaam Karega?)

Codex aur ek aam chatbot mein farq **"Agentic Loop + Tool Calling"** ka hota hai. Aapko yeh 5 core modules code karne honge:

### Concept 1: `package.json` Registration (VS Code Integration)
`package.json` VS Code ko batata hai ke aapki extension kahan dikhegi:
* **`viewsContainers.activitybar`:** Left sidebar mein **NoshahiDevs** ka amber icon add karta hai.
* **`views`:** Us icon par click karne se ek `webview` panel (`noshahidevs.chatView`) khulta hai.
* **`commands`:**
  * `noshahidevs.openChat` (Shortcut: `Ctrl+Shift+L`)
  * `noshahidevs.fixCurrentError` (Right-click context menu: *"NoshahiDevs - Fix This Bug"*)
  * `noshahidevs.explainCode` (Selected code samajhne ke liye)

### Concept 2: The Agent Loop (`src/agent/agentLoop.ts`)
Jab user prompt deta hai—maslan: *"OrderController.cs mein 500 error aa raha hai jab SQL query null return karti hai, fix karo"*—toh code is `while` loop mein chalta hai:
1. **Context Gathering:** Active editor ki file, cursor selection, aur `vscode.languages.getDiagnostics()` se current errors nikal kar system prompt mein attach karein.
2. **LLM Call with Tools:** `llmClient.ts` ke zariye API ko messages aur `tools` array bhejein.
3. **Check Response Type:**
   * Agar LLM `tool_calls` return kare (maslan `read_file("Controllers/OrderController.cs")`), toh aapka code woh tool execute karta hai, output ko `role: "tool"` message bana kar wapas LLM ko bhejta hai, aur loop repeat hota hai.
   * Jab LLM saari files padh kar `edit_file` tool call karta hai, toh **Diff Preview** trigger hota hai.
   * Jab LLM final text summary deta hai, toh loop break ho jata hai.

### Concept 3: Multi-File Editing & Diff Preview (`src/tools/diffTools.ts`)
Codex ki sab se pasandeeda feature **Accept / Reject Diff** hai:
1. Edit apply karne se pehle `checkpointManager.ts` original file ka content memory mein save karega.
2. Naya content ek temporary virtual document (`untitled:` ya custom `TextDocumentContentProvider` URI) mein rakhein.
3. `vscode.commands.executeCommand('vscode.diff', originalUri, proposedUri, 'NoshahiDevs Proposed Edit')` run karein—is se VS Code mein side-by-side Red/Green diff khul jayega.
4. Chat UI mein **Accept (`#F5A623`)** aur **Reject (`#CC1100`)** buttons dikhayein. Accept par `vscode.WorkspaceEdit()` se real file save ho jayegi.

### Concept 4: Automatic Error Detection & Self-Healing (`diagnosticsTool.ts` + `terminalTool.ts`)
* **Compiler/Linter Errors:** `vscode.languages.getDiagnostics()` aapko poore workspace ke C#, TypeScript, Angular, aur SQL errors deta hai (file path, line number, error message). Agent khud in errors ko padh kar fix kar sakta hai.
* **Terminal Execution:** `child_process.spawn` se command chalayein (e.g., `dotnet build` ya `ng build`). **Security Rule:** Har terminal command chalane se pehle Chat UI mein user se **"Allow Command (`#F5A623`)"** ki permission lein (bilkul Codex ki tarah). Agar build fail ho, toh stderr output wapas `agentLoop` ko dein taake agent khud dobara fix kare.

### Concept 5: `@file` Context Mentions (Webview UI)
* Chat input box mein jab user `@` type kare, toh webview `postMessage({ type: 'searchFiles', query })` bhejega.
* Extension backend `vscode.workspace.findFiles('**/*', '**/node_modules/**')` se matching files ki list bhejega, jisse user kisi bhi `.cs`, `.ts`, `.html`, ya `.sql` file ko directly prompt mein tag kar sakega.

---

## 5. Step 3: Complete Testing Plan (Release Se Pehle 100% Verification)

Extension ko publish karne se pehle in 5 testing stages ko pass karna zaroori hai:

### Stage 1: Extension Development Host Live Testing (`F5`)
1. VS Code mein `F5` press karein -> Nayi **[Extension Development Host]** window khulegi.
2. Is window mein apna koi real project (Angular ya .NET Web API) open karein.
3. Activity Bar mein **NoshahiDevs** icon par click karke sidebar panel verify karein.

### Stage 2: Functional Feature Checklist
Har feature ko in real scenarios par test karein:
* [ ] **API Key Persistence:** API key save karke VS Code band karein aur dobara kholein—key `SecretStorage` se load honi chahiye.
* [ ] **Single-File Bug Fix:** Ek `.ts` ya `.cs` file mein jaan-boojh kar syntax ya null-reference bug dalein -> Prompt dein -> Check karein ke diff sahi banta hai aur Accept par file update hoti hai.
* [ ] **Multi-File Refactoring:** Prompt dein: *"Ek naya `ProductDTO` banao aur `ProductController` mein use karo"* -> Verify karein ke agent ek file create aur doosri edit karta hai.
* [ ] **Diagnostics Auto-Fix:** Red squiggly error par right-click -> *"NoshahiDevs - Fix This Bug"* -> Verify karein ke error khatam hota hai.
* [ ] **Terminal Command & Loop:** Agent se `dotnet build` ya `npm run build` chalwayein -> Permission prompt aana chahiye -> Build error aane par agent khud dobara fix try kare.
* [ ] **Checkpoint Revert:** Edit accept karne ke baad **"Undo Last Agent Action"** click karein -> File 100% purani halat mein wapas aani chahiye.

### Stage 3: Edge Cases & Security Testing
* **Invalid / Expired API Key:** Ghalat key dalne par extension crash na ho, balki `#CC1100` alert badge ke saath clear error message dikhaye.
* **Large Workspace:** 5,000+ files wale project (jismein `node_modules` ya `bin/obj` ho) mein `findFiles` hang na ho (`.gitignore` rules respect kare).
* **Prompt Injection / Destructive Commands:** Verify karein ke agent user ki approval ke baghair `rm -rf`, `DROP TABLE`, ya `git push --force` kabhi run na kar sake.

### Stage 4: Automated Unit & Integration Tests
`@vscode/test-electron` use karke `src/test/` mein automated tests likhein aur chalayein:
```bash
npm test
```
Is mein `fileTools`, `checkpointManager`, aur `toolRegistry` ke JSON parsing tests verify karein.

### Stage 5: Local `.vsix` Package Installation Test
Publish karne se pehle real user ki tarah install karke dekhein:
```bash
vsce package
```
Is se `noshahidevs-coding-agent-0.0.1.vsix` file banegi. Ab normal VS Code kholein -> Extensions (`Ctrl+Shift+X`) -> `...` menu -> **Install from VSIX...** -> File select karein aur test karein.

---

## 6. Step 4: VS Code Marketplace Par Publish Karne Ka Complete Process

Jab saare tests pass ho jayein, toh apni extension ko poori duniya ke developers ke liye live karein:

### 6.1 Branding & Marketplace Metadata Tayyar Karein
1. **`media/icon.png`:** Exact `128x128` pixels ka PNG logo banayein (Dark Charcoal `#1E1E1E` background par Amber `#F5A623` monogram/icon). *(SVG Marketplace icon mein allowed nahi hota, sirf PNG)*.
2. **`package.json` Final Polish:**
   ```json
   {
     "name": "noshahidevs-coding-agent",
     "displayName": "NoshahiDevs - AI Coding Agent",
     "description": "Autonomous AI coding agent for multi-file editing, automated bug fixing, and terminal execution.",
     "version": "1.0.0",
     "publisher": "NoshahiDevs",
     "icon": "media/icon.png",
     "categories": ["AI", "Chat", "Programming Languages"],
     "keywords": ["ai", "coding agent", "codex", "bug fix", "noshahidevs", "dotnet", "angular"],
     "repository": {
      "type": "git",
      "url": "https://github.com/noshahi-devs/noshahidevs-ai-coding-agent.git"
   },
     "galleryBanner": {
       "color": "#1E1E1E",
       "theme": "dark"
     }
   }
   ```
3. **`README.md`:** Is mein high-quality screenshots/GIFs lagayein (Chat UI, Diff view, Free API setup steps). Yahi Marketplace ke **DETAILS** tab mein dikhega.

### 6.2 Azure DevOps Personal Access Token (PAT) Banayein
Microsoft Marketplace par publish karne ke liye PAT zaroori hai:
1. `dev.azure.com` par Microsoft account se login karein aur ek organization banayein.
2. Top-right **User Settings** -> **Personal Access Tokens** -> **+ New Token**.
3. **Name:** `VSCodeMarketplace`
4. **Organization:** **All accessible organizations** (Yeh select karna lazmi hai!).
5. **Scopes:** Custom defined -> **Marketplace** -> **Manage** check karein.
6. **Create** par click karein aur token ko copy karke mehfooz kar lein.

### 6.3 Publisher Account Banayein aur Publish Karein
1. `marketplace.visualstudio.com/manage` par jayein.
2. **Create publisher** par click karein:
   * **Name:** `NoshahiDevs - AI Coding Agent`
   * **ID:** `NoshahiDevs` (Yeh `package.json` ke `"publisher"` field se exact match hona chahiye).
3. Ab apne project terminal mein login aur publish commands chalayein:
   ```bash
   vsce login NoshahiDevs
   # Yahan apna Azure DevOps PAT paste karein
   
   vsce publish
   ```
4. **Verification:** 5 se 10 minute ke andar aapki extension `https://marketplace.visualstudio.com/items?itemName=NoshahiDevs.noshahidevs-coding-agent` par live ho jayegi aur har koi VS Code ke Extensions search bar mein **"NoshahiDevs"** likh kar install kar sakega!

---

## 7. Future Updates Kaise Push Karein?
Jab bhi aap naye features add karein (maslan v1.0.1 ya v1.1.0):
```bash
git add .
git commit -m "feat: added multi-file diff preview and Groq model support"
git push origin main

vsce publish patch   # 1.0.0 -> 1.0.1 ke liye
# ya
vsce publish minor   # 1.0.0 -> 1.1.0 ke liye
```
VS Code khud tamaam installed users ko auto-update bhej dega!