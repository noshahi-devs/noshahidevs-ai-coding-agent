# NoshahiDevs — 4-Layer Autonomous AI Coding Agent Upgrade Roadmap

> **Execution Rule (Test-Gated Progression):**  
> Is roadmap ke **4 Phases** ko strictly ek-ek karke implement karein. Har phase ke aakhir mein diye gaye **Automated Unit Tests + Manual Verification Gates** jab tak 100% pass na hon, **next phase start na karein**.

---

## Architecture Overview (4 Pillars)

1. **Phase 1 — Brain (BYOK Frontier Providers + Multimodal Vision + Task-Based Routing)**
2. **Phase 2 — Hands (`apply_patch` Diff Tool + Self-Healing VS Code Diagnostics Loop)**
3. **Phase 3 — Eyes (Live Webpage & UI Inspector via Playwright / Headless Browser + Console/DOM Reader)**
4. **Phase 4 — Full-Stack & DB Awareness (Read-Only `inspect_db_schema` + MCP Client Integration)**

---

## Phase 1: Brain — BYOK Multi-Provider, Vision Support & Task-Based Routing

### Objective
Chhote `1.5b` local models ke bajaye frontier coding/vision/reasoning models (OpenRouter, Anthropic, OpenAI, Groq, aur optional Ollama) ko BYOK (Bring Your Own Key) ke saath support karna, attached images ko base64 multimodal vision payload mein bhejna, aur task ke mutabiq automatic model routing lagana.

### Implementation Prompt (Paste into Your Coding Agent)
```text
Implement Phase 1 (Brain: BYOK Multi-Provider, Multimodal Vision & Task-Based Model Routing) in NoshahiDevs AI Coding Agent:

1. **Multi-Provider BYOK Support (`⋯` → Settings):**
   - Support OpenRouter, Anthropic, OpenAI, Groq, and Ollama in provider settings with secure key storage (`context.secrets`) and clean provider/model configuration.
   - Ensure model/URL normalization never corrupts model names or hits 404s.

2. **3-Slot Task-Based Model Routing:**
   - Allow configuring three model slots in Settings (with sensible fallbacks to the primary model if a slot is left blank):
     - **Coding & Edits Model** (default/fast file & tool execution)
     - **Vision Model** (automatically selected when images/screenshots are attached or UI visual inspection runs)
     - **Reasoning & Architecture Model** (automatically selected for complex debugging, SQL/schema design, or multi-file architecture prompts)
   - Show a subtle indicator in the activity status showing which route was chosen (e.g., `Routing: Vision` / `Routing: Reasoning` / `Routing: Coding`).

3. **Real Multimodal Image Attachments:**
   - When the user attaches images (`png`, `jpg`, `jpeg`, `webp`) via `+` picker or clipboard paste, encode them as base64 data URLs and send them in the provider's native multimodal content format (`image_url` / Anthropic `image` block) instead of treating images as plain filenames.

4. **Unit Tests & Packaging:**
   - Add unit tests covering: provider config serialization, task-based model router selection (image -> Vision, SQL/architecture -> Reasoning, default -> Coding), and multimodal image payload formatting.
   - Run `npm run compile`, `npm test`, `npm run build`, and `npx vsce package`.
```

### Phase 1 — Mandatory Test Gate (Must Pass Before Phase 2)
- [ ] **Automated Gate 1.1:** `npm run compile` passes with 0 TypeScript errors.
- [ ] **Automated Gate 1.2:** `npm test` passes all existing tests + new Phase 1 unit tests (provider routing + base64 image payload formatting).
- [ ] **Automated Gate 1.3:** `npm run build` and `npx vsce package` generate a fresh `.vsix` cleanly.
- [ ] **Manual Gate 1.4 (Provider & Routing Check):** `⋯` → Settings mein API key + Coding/Vision/Reasoning models save karein; chat mein aam sawal bhejne par Coding route, image attach karne par Vision route, aur SQL/architecture prompt par Reasoning route select ho.
- [ ] **Manual Gate 1.5 (Vision Check):** Koi UI screenshot attach karke poochein *"Is screenshot mein kya UI elements hain?"* — agent image ko actually read karke accurate jawab de.

> **STOP:** Jab tak Gates **1.1 – 1.5** pass na hon, Phase 2 start na karein.

---

## Phase 2: Hands — `apply_patch` Targeted Diffs & Self-Healing Diagnostics Loop

### Objective
Poori file overwrite karne ke bajaye exact line/block replacement (`apply_patch` / `edit_file`) add karna, aur har edit ke baad VS Code diagnostics (`vscode.languages.getDiagnostics`) + build/test checks chala kar errors ko khud fix (Self-Heal) karna.

### Implementation Prompt (Paste into Your Coding Agent)
```text
Implement Phase 2 (Hands: Targeted Patch Editing & Self-Healing Diagnostics Loop) in NoshahiDevs AI Coding Agent:

1. **Targeted `edit_file` / `apply_patch` Tool:**
   - Add an `edit_file` tool that replaces exact target code blocks/lines inside an existing file without rewriting the whole file, preserving formatting and feeding cleanly into the `View Changes` diff tracker (`Save All` / `Reject All`).

2. **Automatic Post-Edit Diagnostics (`vscode.languages.getDiagnostics`):**
   - After any `write_file` or `edit_file` tool executes, wait briefly (~500ms) for language servers and inspect `vscode.languages.getDiagnostics(fileUri)` for `DiagnosticSeverity.Error` entries.
   - If new errors exist in the modified file, automatically feed those exact line numbers and error messages back into the agent loop so the model fixes them before finishing (capped at max 3 self-heal retries per file to prevent infinite loops).

3. **Build/Test Verification Helper:**
   - Instruct the agent in the system prompt that after multi-file feature edits, it should verify the workspace build/tests (respecting `Manual` / `Auto` permission mode) and report zero diagnostics errors in its final **Conclusion**.

4. **Unit Tests & Packaging:**
   - Add unit tests for `edit_file` exact patch replacement (including mismatch error handling) and diagnostics self-heal loop termination (stops once errors reach 0 or max retry cap is hit).
   - Run `npm run compile`, `npm test`, `npm run build`, and `npx vsce package`.
```

### Phase 2 — Mandatory Test Gate (Must Pass Before Phase 3)
- [ ] **Automated Gate 2.1:** `npm run compile` passes with 0 errors.
- [ ] **Automated Gate 2.2:** `npm test` passes all Phase 1 + Phase 2 unit tests (`edit_file` patch matching, failure reporting, and diagnostics retry cap).
- [ ] **Automated Gate 2.3:** `npm run build` and `npx vsce package` succeed.
- [ ] **Manual Gate 2.4 (Targeted Diff Check):** Kisi 100+ line file mein sirf ek function change karne ko kahein — `View Changes` diff mein sirf wahi lines modified dikhein, poori file rewrite na ho.
- [ ] **Manual Gate 2.5 (Self-Healing Check):** Agent ko aisa edit karne ko kahein jisme ek deliberate type/syntax error aaye — agent diagnostics parh kar khud error fix kare aur end mein 0 errors ke saath **Conclusion** de.

> **STOP:** Jab tak Gates **2.1 – 2.5** pass na hon, Phase 3 start na karein.

---

## Phase 3: Eyes — Live Webpage & UI Inspector (Playwright / Headless Browser)

### Objective
Localhost ya live URLs (jaise `http://localhost:4200` ya `http://localhost:3000`) ka live screenshot, clean DOM + computed CSS styles, aur browser console/network errors capture karke Vision + Coding model ko dena taake UI bugs pixel-level par fix ho sakein.

### Implementation Prompt (Paste into Your Coding Agent)
```text
Implement Phase 3 (Eyes: Live Webpage & UI Design Inspector) in NoshahiDevs AI Coding Agent:

1. **Add `inspect_webpage` Tool (Respecting `Manual` / `Auto` Permissions):**
   - Implement an `inspect_webpage(url, selector?)` tool that launches a headless browser (Playwright/Puppeteer or system Edge/Chrome CDP fallback if Playwright browsers aren't pre-installed) to open the target URL safely.
   - Capture:
     - **Full-page or viewport PNG screenshot** (base64 encoded) and automatically attach/route it to the configured **Vision Model** in the next agent turn.
     - **Clean DOM & Computed CSS Summary** (key layout containers, flex/grid properties, colors, fonts, overflow/visibility issues).
     - **Console Errors & Failed Network Requests** (`console.error`, `pageerror`, and HTTP >= 400 responses).

2. **Graceful Setup Fallback:**
   - If Playwright/browser binary is missing on the user's machine, return a clear, actionable message explaining how to install/configure it (and fall back to HTTP HTML/metadata inspection instead of crashing).

3. **Codex-Style Activity Status:**
   - Show clean activity labels (`Opening webpage...`, `Capturing UI screenshot & DOM...`, `Analyzing layout with Vision...`) and a concise **Conclusion** with exact CSS/HTML fixes.

4. **Unit Tests & Packaging:**
   - Add unit tests for URL validation, DOM/console payload truncation, and graceful fallback when browser launch fails.
   - Run `npm run compile`, `npm test`, `npm run build`, and `npx vsce package`.
```

### Phase 3 — Mandatory Test Gate (Must Pass Before Phase 4)
- [ ] **Automated Gate 3.1:** `npm run compile` passes with 0 errors.
- [ ] **Automated Gate 3.2:** `npm test` passes all Phase 1–3 unit tests (URL safety validation, DOM/console formatting, fallback handling).
- [ ] **Automated Gate 3.3:** `npm run build` and `npx vsce package` succeed.
- [ ] **Manual Gate 3.4 (Localhost UI Inspection):** Ek local HTML/Angular/React server (`http://localhost:...`) chala kar agent ko URL dein aur poochein *"Is page ka layout check karo aur alignment fix karo"* — agent screenshot + DOM + console errors capture karke real layout issues bataye aur CSS fix apply kare.

> **STOP:** Jab tak Gates **3.1 – 3.4** pass na hon, Phase 4 start na karein.

---

## Phase 4: Backend & SQL Database Awareness (Read-Only `inspect_db_schema` + MCP Client)

### Objective
Agent ko backend + database schema ki mukammal samajh dena: ek safe read-only `inspect_db_schema` tool (SQL Server / Postgres / SQLite tables, columns, primary/foreign keys, stored procedures) aur standard **MCP (Model Context Protocol) Client** support taake external MCP servers (SQL Server, GitHub, Postgres, Filesystem) connect ho sakein.

### Implementation Prompt (Paste into Your Coding Agent)
```text
Implement Phase 4 (Full-Stack & DB Awareness: Read-Only `inspect_db_schema` + MCP Client) in NoshahiDevs AI Coding Agent:

1. **Read-Only `inspect_db_schema` Tool:**
   - Add a read-only database schema inspection tool (`inspect_db_schema`) configured via Settings or `.env` / workspace config (supporting SQL Server, PostgreSQL, and SQLite).
   - Extract tables, column names, data types, nullability, primary keys, foreign keys, and stored procedure names in a compact schema summary so the model never hallucinates column names or writes broken SQL.
   - Enforce strict read-only safety (never execute `DROP`, `DELETE`, `UPDATE`, `INSERT`, or `ALTER` through this tool).

2. **MCP (Model Context Protocol) Client Integration:**
   - Add MCP server configuration support (e.g., via `.noshahidevs/mcp.json` or VS Code settings) supporting `stdio` MCP servers.
   - Discover tools exposed by connected MCP servers at startup/reload, register them dynamically into the agent's tool registry (respecting `Manual` / `Auto` approval cards), and display connected MCP server count in the left sidebar drawer or `⋯` menu.

3. **Full-Stack Context Workflow:**
   - Ensure the agent can combine UI inspection + frontend files + backend controllers/routes + `inspect_db_schema` in a single task loop to build end-to-end features cleanly.

4. **Unit Tests & Packaging:**
   - Add unit tests for: schema formatter output, read-only SQL guardrails, and MCP tool discovery/registration mocking.
   - Run `npm run compile`, `npm test`, `npm run build`, and `npx vsce package`.
```

### Phase 4 — Mandatory Test Gate (Final Verification)
- [ ] **Automated Gate 4.1:** `npm run compile` passes with 0 errors.
- [ ] **Automated Gate 4.2:** `npm test` passes all Phase 1–4 unit tests (DB schema formatting, read-only guard, MCP tool registration).
- [ ] **Automated Gate 4.3:** `npm run build` and `npx vsce package` produce the final production `.vsix`.
- [ ] **Manual Gate 4.4 (DB Schema Check):** Ek test database (SQL Server / Postgres / SQLite) connect karke poochein *"Users table ka schema parh kar matching API endpoint aur frontend form banao"* — agent exact column names aur types ke saath code generate kare.
- [ ] **Manual Gate 4.5 (MCP Client Check):** Ek sample `stdio` MCP server configure karein aur verify karein ke us ke tools `Manual` approval card ke saath execute hote hain.

---

## Final Release Checklist
- [ ] All 4 Phases completed in order with 100% passing unit tests (`npm test`).
- [ ] Zero workspace compile/lint errors (`npm run compile` & `npm run build`).
- [ ] Final `noshahidevs-coding-agent-0.0.1.vsix` packaged, installed, and verified across UI, Vision, Self-Healing Edits, Live Webpage Inspection, and DB/MCP workflows.