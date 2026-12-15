const vscode = acquireVsCodeApi();
const appStylesheet = document.getElementById("app-stylesheet");
if (appStylesheet) {
  appStylesheet.rel = "stylesheet";
}
const messages = document.getElementById("messages");
const prompt = document.getElementById("prompt");
const fileMatches = document.getElementById("fileMatches");
const attachmentStrip = document.getElementById("attachment-strip");
const imageLightbox = document.getElementById("image-lightbox");
const lightboxImage = document.getElementById("image-lightbox-image");
const lightboxClose = document.getElementById("image-lightbox-close");
const sendButton = document.getElementById("send");
const currentFolder = document.getElementById("current-folder");
const splash = document.getElementById("splash");
const splashStatus = document.getElementById("splash-status");
const stopButton = document.getElementById("stop");
const historyDrawer = document.getElementById("history-drawer");
const historyList = document.getElementById("history-list");
const settingsDialog = document.getElementById("settings-dialog");
const settingsProvider = document.getElementById("settings-provider");
const settingsModel = document.getElementById("settings-model");
const ollamaUrlRow = document.getElementById("ollama-url-row");
const ollamaBaseUrl = document.getElementById("ollama-base-url");
const ollamaConnectionStatus = document.getElementById("ollama-connection-status");
const settingsMessage = document.getElementById("settings-message");
const settingsSaveButton = document.getElementById("settings-save");
const settingsCodingModel = document.getElementById("settings-coding-model");
const settingsVisionModel = document.getElementById("settings-vision-model");
const settingsReasoningModel = document.getElementById("settings-reasoning-model");
const settingsApiKey = document.getElementById("settings-api-key");
const settingsApiKeyRow = document.getElementById("settings-api-key-row");
const welcomeTemplate = document.querySelector(".welcome")?.cloneNode(true);
const splashStartedAt = performance.now();
let splashDismissScheduled = false;
let generationActive = false;
let savedOllamaBaseUrl = "";
let requestedOllamaBaseUrl = "";
let attachedItems = [];
let mentionItems = [];
let mentionSelection = 0;
let activeMentionQuery = null;
let recentFolders = [];
let currentWorkspace = currentFolder.dataset.hasWorkspace === "true"
  ? { name: currentFolder.dataset.name, path: currentFolder.dataset.path }
  : null;

function finishSplashDismissal() {
  if (!splash || splash.classList.contains("is-hiding")) {
    return;
  }
  splash.classList.add("is-hiding");
  splash.setAttribute("aria-hidden", "true");
  window.setTimeout(() => splash.remove(), 400);
}

function dismissSplashAfterReady() {
  if (!splash || splash.classList.contains("is-hiding") || splashDismissScheduled) {
    return;
  }
  splashDismissScheduled = true;
  const minimumDuration = 1400;
  const remainingDuration = Math.max(
    0,
    minimumDuration - (performance.now() - splashStartedAt)
  );
  window.setTimeout(finishSplashDismissal, remainingDuration);
}

function openSettings() {
  settingsDialog.hidden = false;
  settingsMessage.textContent = "Loading settings…";
  settingsMessage.classList.remove("is-error");
  vscode.postMessage({ type: "settings" });
  document.getElementById("settings-close").focus();
}

function closeSettings() {
  settingsDialog.hidden = true;
}

function updateSettingsProviderVisibility() {
  ollamaUrlRow.hidden = settingsProvider.value !== "ollama";
  settingsApiKeyRow.hidden = settingsProvider.value === "ollama";
}

function saveOllamaUrlIfChanged() {
  const value = ollamaBaseUrl.value.trim();
  if (settingsProvider.value !== "ollama" ||
      value === savedOllamaBaseUrl || value === requestedOllamaBaseUrl) return;
  requestedOllamaBaseUrl = value;
  vscode.postMessage({ type: "saveOllamaBaseUrl", baseUrl: value });
}

document.getElementById("splash-dismiss").addEventListener("click", finishSplashDismissal);
lightboxClose.addEventListener("click", closeImageLightbox);
imageLightbox.addEventListener("click", (event) => {
  if (event.target === imageLightbox) closeImageLightbox();
});
document.getElementById("settings-close").addEventListener("click", closeSettings);
document.getElementById("settings-cancel").addEventListener("click", closeSettings);
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) closeSettings();
});
settingsProvider.addEventListener("change", () => {
  updateSettingsProviderVisibility();
  settingsMessage.textContent = "";
  vscode.postMessage({ type: "providerChanged", provider: settingsProvider.value });
});
ollamaBaseUrl.addEventListener("blur", saveOllamaUrlIfChanged);
ollamaBaseUrl.addEventListener("change", saveOllamaUrlIfChanged);
document.getElementById("test-ollama-connection").addEventListener("click", () => {
  ollamaConnectionStatus.textContent = "Testing connection…";
  ollamaConnectionStatus.classList.remove("is-success", "is-error");
  vscode.postMessage({ type: "testOllamaConnection", baseUrl: ollamaBaseUrl.value });
});
document.getElementById("settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  settingsSaveButton.disabled = true;
  settingsMessage.textContent = "Saving settings…";
  settingsMessage.classList.remove("is-error");
  vscode.postMessage({
    type: "saveSettings",
    provider: settingsProvider.value,
    model: settingsModel.value,
    ollamaBaseUrl: ollamaBaseUrl.value,
    apiKey: settingsApiKey.value,
    codingModel: settingsCodingModel.value,
    visionModel: settingsVisionModel.value,
    reasoningModel: settingsReasoningModel.value
  });
});
window.setTimeout(() => {
  if (splashStatus?.isConnected && !splashDismissScheduled) {
    splashStatus.textContent = "Checking provider settings...";
  }
}, 700);
window.setTimeout(() => {
  if (splashStatus?.isConnected && !splashDismissScheduled) {
    splashStatus.textContent = "Preparing your workspace...";
  }
}, 1900);
window.setTimeout(() => {
  if (splashStatus?.isConnected) {
    splashStatus.textContent = "Taking longer than expected — opening chat...";
    dismissSplashAfterReady();
  }
}, 8000);

function addMessage(type, text, metadata = {}) {
  document.querySelector(".welcome")?.remove();
  if (type === "assistant" && metadata.id) {
    messages.querySelector(`[data-stream-id="${String(metadata.id).replace(/["\\]/g, "\\$&")}"]`)?.remove();
  }
  const element = document.createElement("div");
  element.className = `message ${type}`;
  if (type === "assistant") {
    element.classList.add("markdown");
    renderMarkdown(element, String(text ?? ""));
  } else if (type === "tool") {
    const details = document.createElement("details");
    details.className = "tool-step";
    if (metadata.id) details.dataset.toolId = String(metadata.id);
    const summary = document.createElement("summary");
    const argsValue = metadata.args ?? {};
    const location = argsValue.command ?? argsValue.path ?? argsValue.query ?? argsValue.url ?? "";
    const complete = Object.prototype.hasOwnProperty.call(metadata, "result");
    details.dataset.toolName = String(metadata.name ?? "unknown");
    details.dataset.toolLocation = String(location);
    summary.textContent = getToolStepLabel(
      details.dataset.toolName,
      metadata.success !== false,
      !complete
    );
    const args = document.createElement("pre");
    args.textContent = JSON.stringify(metadata.args ?? {}, null, 2);
    details.append(summary, args);
    if (complete) {
      const result = document.createElement("pre");
      result.className = "tool-result";
      result.textContent = `Result:\n${metadata.result}`;
      details.appendChild(result);
    }
    element.appendChild(details);
  } else if (type === "user") {
    element.textContent = String(text ?? "");
    const images = (metadata.attachments ?? []).filter(isPreviewableImage);
    if (images.length) {
      const previews = document.createElement("div");
      previews.className = "message-attachments";
      for (const image of images) {
        previews.appendChild(createImagePreviewButton(image, "chat-image-preview"));
      }
      element.appendChild(previews);
    }
    const actions = document.createElement("div");
    actions.className = "user-message-actions";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "user-message-action";
    copy.textContent = "⧉";
    copy.title = "Copy prompt";
    copy.setAttribute("aria-label", "Copy prompt");
    const copyId = `copy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    copy.dataset.copyId = copyId;
    copy.addEventListener("click", () => {
      vscode.postMessage({ type: "copyPrompt", text: String(text ?? ""), requestId: copyId });
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "user-message-action";
    edit.textContent = "✎";
    edit.title = "Edit prompt";
    edit.setAttribute("aria-label", "Edit prompt");
    edit.addEventListener("click", () => {
      prompt.value = String(text ?? "");
      attachedItems = (metadata.attachments ?? [])
        .filter(isPreviewableImage)
        .map((item) => ({ ...item, path: item.path ?? `clipboard/${item.name}` }));
      renderAttachments();
      resizePrompt();
      updateComposerState();
      prompt.focus();
      prompt.setSelectionRange(prompt.value.length, prompt.value.length);
    });
    actions.append(copy, edit);
    element.appendChild(actions);
  } else if (type === "error" && metadata.title) {
    element.classList.add("request-error");
    const title = document.createElement("strong");
    title.className = "request-error-title";
    title.textContent = metadata.title;
    const detail = document.createElement("div");
    detail.className = "request-error-detail";
    detail.textContent = metadata.detail ?? String(text ?? "");
    const suggestion = document.createElement("div");
    suggestion.className = "request-error-suggestion";
    suggestion.textContent = metadata.suggestion ?? "";
    element.append(title, detail, suggestion);
  } else {
    element.textContent = String(text ?? "");
  }
  messages.appendChild(element);
  messages.scrollTop = messages.scrollHeight;
}

function getToolStepLabel(name, success, running) {
  if (name === "list_files" || name === "read_file" || name === "search_files") {
    return running ? "Inspecting workspace..." : success ? "Inspected workspace" : "Workspace inspection needs attention";
  }
  if (name === "fetch_url") {
    return running ? "Reviewing webpage..." : success ? "Reviewed webpage" : "Could not retrieve webpage";
  }
  if (name === "run_command" || name === "run_terminal") {
    return running ? "Running command..." : success ? "Ran command" : "Command needs attention";
  }
  if (name === "get_diagnostics") {
    return running ? "Checking diagnostics..." : success ? "Checked diagnostics" : "Diagnostics check needs attention";
  }
  if (name === "write_file" || name === "edit_file" || name === "preview_edit" || name === "delete_file") {
    return running ? "Updating files..." : success ? "Updated files" : "File update needs attention";
  }
  return running ? "Working..." : success ? "Completed step" : "Step needs attention";
}

function addStreamDelta(message) {
  let stream = Array.from(messages.querySelectorAll("[data-stream-id]"))
    .find((element) => element.dataset.streamId === String(message.id));
  if (!stream) {
    document.querySelector(".welcome")?.remove();
    stream = document.createElement("div");
    stream.className = "message assistant stream-message";
    stream.dataset.streamId = String(message.id);
    messages.appendChild(stream);
  }
  stream.textContent += String(message.text ?? "");
  messages.scrollTop = messages.scrollHeight;
}

function replaceConversation(entries) {
  attachedItems = [];
  renderAttachments();
  updateComposerState();
  messages.replaceChildren();
  if (!entries || entries.length === 0) {
    if (welcomeTemplate) messages.appendChild(welcomeTemplate.cloneNode(true));
    return;
  }
  for (const entry of entries) {
    addMessage(entry.type, entry.text, entry);
  }
}

function renderHistory(sessions) {
  historyList.replaceChildren();
  for (const session of sessions ?? []) {
    const row = document.createElement("div");
    row.className = "history-item";
    const load = document.createElement("button");
    load.className = "history-load";
    const title = document.createElement("strong");
    title.textContent = session.title;
    const meta = document.createElement("small");
    meta.textContent = `${new Date(session.updatedAt).toLocaleString()} · ${session.messageCount} messages`;
    load.append(title, meta);
    load.addEventListener("click", () => {
      vscode.postMessage({ type: "loadSession", id: session.id });
      historyDrawer.hidden = true;
    });
    const remove = document.createElement("button");
    remove.className = "history-delete";
    remove.textContent = "Delete";
    remove.title = "Delete chat";
    remove.addEventListener("click", () => vscode.postMessage({ type: "deleteSession", id: session.id }));
    row.append(load, remove);
    historyList.appendChild(row);
  }
  if (!sessions?.length) {
    const empty = document.createElement("small");
    empty.textContent = "No saved chats yet.";
    historyList.appendChild(empty);
  }
}

function renderApproval(request) {
  const card = document.createElement("section");
  card.className = "approval-card";
  const title = document.createElement("strong");
  title.textContent = request.title;
  const detail = document.createElement("pre");
  detail.textContent = request.detail;
  const buttons = document.createElement("div");
  buttons.className = "approval-actions";
  const options = [
    ["approve", request.kind === "command" ? "Approve / Run" : request.kind === "network" ? "Allow fetch" : "Approve"],
    ["reject", request.kind === "command" ? "Reject / Skip" : request.kind === "network" ? "Block fetch" : "Reject"],
    ["always", "Always Allow for Session"]
  ];
  for (const [decision, label] of options) {
    const button = document.createElement("button");
    button.textContent = label;
    if (decision === "reject") button.className = "reject";
    button.addEventListener("click", () => {
      vscode.postMessage({ type: "approveOperation", id: request.id, decision });
      card.remove();
    });
    buttons.appendChild(button);
  }
  card.append(title, detail, buttons);
  messages.appendChild(card);
  messages.scrollTop = messages.scrollHeight;
}

function renderChanges(message) {
  const bar = document.getElementById("changes-summary");
  bar.replaceChildren();
  const changes = message.changes ?? [];
  bar.hidden = changes.length === 0;
  if (!changes.length) return;

  const summary = document.createElement("strong");
  summary.textContent = `${changes.length} file${changes.length === 1 ? "" : "s"} changed  +${message.added ?? 0} -${message.removed ?? 0}`;
  const view = document.createElement("button");
  view.className = "change-action";
  view.textContent = "View Changes";
  const save = document.createElement("button");
  save.className = "change-action";
  save.textContent = "Save All";
  const reject = document.createElement("button");
  reject.className = "change-action";
  reject.textContent = "Reject All";
  const list = document.createElement("div");
  list.className = "changes-list";
  list.hidden = true;
  for (const change of changes) {
    const row = document.createElement("div");
    row.className = "change-row";
    const open = document.createElement("button");
    open.className = "change-open";
    open.textContent = change.path;
    open.addEventListener("click", () => vscode.postMessage({ type: "openChange", path: change.path }));
    const stats = document.createElement("span");
    stats.className = "change-stats";
    stats.textContent = `+${change.added} -${change.removed}`;
    const keep = document.createElement("button");
    keep.textContent = "Keep";
    keep.title = "Keep this change";
    keep.addEventListener("click", () => vscode.postMessage({ type: "keepChange", path: change.path }));
    const revert = document.createElement("button");
    revert.textContent = "Revert";
    revert.title = "Revert this file";
    revert.addEventListener("click", () => vscode.postMessage({ type: "revertChange", path: change.path }));
    row.append(open, stats, keep, revert);
    list.appendChild(row);
  }
  view.addEventListener("click", () => { list.hidden = !list.hidden; });
  save.addEventListener("click", () => vscode.postMessage({ type: "saveAllChanges" }));
  reject.addEventListener("click", () => vscode.postMessage({ type: "rejectAllChanges" }));
  bar.append(summary, view, save, reject, list);
}

function updateComposerState() {
  sendButton.disabled = generationActive || (!prompt.value.trim() && attachedItems.length === 0);
}

function resizePrompt() {
  prompt.style.height = "42px";
  prompt.style.height = `${Math.min(132, Math.max(42, prompt.scrollHeight))}px`;
}

function renderAttachments() {
  attachmentStrip.replaceChildren();
  attachmentStrip.hidden = attachedItems.length === 0;
  for (const item of attachedItems) {
    const chip = document.createElement("span");
    chip.className = "attachment-chip";
    if (isPreviewableImage(item)) {
      chip.appendChild(createImagePreviewButton(item, "attachment-image-preview"));
    }
    const badge = document.createElement("span");
    badge.className = "chip-badge";
    badge.textContent = ({ file: "F", image: "IMG", video: "VID", document: "DOC", mention: "@", folder: "DIR", symbol: "SYM", skill: "SKL" })[item.type] ?? "F";
    const name = document.createElement("span");
    name.className = "chip-name";
    name.textContent = item.name;
    name.title = item.path;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = `Remove ${item.name}`;
    remove.setAttribute("aria-label", `Remove ${item.name}`);
    remove.addEventListener("click", () => {
      attachedItems = attachedItems.filter((attached) => attached.id !== item.id);
      renderAttachments();
      updateComposerState();
    });
    chip.append(badge, name, remove);
    attachmentStrip.appendChild(chip);
  }
}

function isPreviewableImage(item) {
  return item?.type === "image" &&
    typeof item.content === "string" &&
    /^data:image\/(?:bmp|gif|jpeg|png|svg\+xml|webp);base64,/i.test(item.content);
}

function createImagePreviewButton(item, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = `Open ${item.name}`;
  button.setAttribute("aria-label", `Open image ${item.name}`);
  const image = document.createElement("img");
  image.src = item.content;
  image.alt = item.name;
  button.appendChild(image);
  button.addEventListener("click", () => {
    lightboxImage.src = item.content;
    lightboxImage.alt = item.name;
    imageLightbox.hidden = false;
    lightboxClose.focus();
  });
  return button;
}

function closeImageLightbox() {
  imageLightbox.hidden = true;
  lightboxImage.removeAttribute("src");
}

async function handleImagePaste(event) {
  const clipboardItems = Array.from(event.clipboardData?.items ?? []);
  const imageFiles = clipboardItems
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter(Boolean)
    .slice(0, 1);
  if (!imageFiles.length) return;

  event.preventDefault();
  const text = event.clipboardData.getData("text/plain");
  if (text) {
    prompt.setRangeText(text, prompt.selectionStart, prompt.selectionEnd, "end");
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  }
  for (const file of imageFiles) {
    if (file.size > 5 * 1024 * 1024) {
      addMessage("error", `${file.name || "Pasted image"} is larger than the 5 MB image preview limit.`);
      continue;
    }
    if (!/^image\/(?:bmp|gif|jpeg|png|svg\+xml|webp)$/i.test(file.type)) {
      addMessage("error", `Unsupported pasted image type: ${file.type || "unknown"}`);
      continue;
    }
    const content = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(reader.result));
      reader.addEventListener("error", () => reject(reader.error));
      reader.readAsDataURL(file);
    }).catch((error) => {
      addMessage("error", `Could not read pasted image: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    if (typeof content !== "string") continue;
    const name = file.name || `pasted-image-${Date.now()}.png`;
    addAttachment({
      id: `clipboard:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      type: "image",
      name,
      path: `clipboard/${name}`,
      content
    });
  }
}

function addAttachment(item) {
  if (!item || typeof item.id !== "string" || typeof item.name !== "string") return;
  if (attachedItems.some((attached) => attached.id === item.id)) return;
  if (attachedItems.length >= 12) {
    addMessage("error", "Attach up to 12 items per message.");
    return;
  }
  attachedItems.push(item);
  renderAttachments();
  updateComposerState();
}

function renderRecentFolders(folders) {
  const list = document.getElementById("recent-folders");
  list.replaceChildren();
  if (!folders?.length) {
    const empty = document.createElement("div");
    empty.className = "folder-empty";
    empty.textContent = "Folders you open will appear here.";
    list.appendChild(empty);
    return;
  }
  for (const folder of folders) {
    const button = document.createElement("button");
    button.className = "folder-item";
    button.type = "button";
    button.textContent = `📁 ${folder.name}`;
    button.title = folder.path;
    button.addEventListener("click", () => {
      vscode.postMessage({ type: "openRecentFolder", uri: folder.uri });
      closeWorkspaceDrawer();
    });
    list.appendChild(button);
  }
}

function openWorkspaceDrawer() {
  document.getElementById("workspace-drawer").hidden = false;
  document.getElementById("drawer-backdrop").hidden = false;
}

function closeWorkspaceDrawer() {
  document.getElementById("workspace-drawer").hidden = true;
  document.getElementById("drawer-backdrop").hidden = true;
}

function hideMentionMenu() {
  fileMatches.hidden = true;
  mentionItems = [];
  mentionSelection = 0;
  activeMentionQuery = null;
}

function renderMentionMenu(items, query) {
  if (activeMentionQuery !== query) return;
  mentionItems = items ?? [];
  mentionSelection = 0;
  fileMatches.replaceChildren();
  if (mentionItems.length === 0) {
    hideMentionMenu();
    return;
  }
  mentionItems.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `file-match${index === mentionSelection ? " selected" : ""}`;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(index === mentionSelection));
    const label = document.createElement("span");
    label.textContent = item.label;
    const kind = document.createElement("small");
    kind.textContent = item.type;
    button.append(label, kind);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => selectMention(item));
    fileMatches.appendChild(button);
  });
  fileMatches.hidden = false;
}

function updateMentionSearch() {
  const beforeCaret = prompt.value.slice(0, prompt.selectionStart);
  const match = beforeCaret.match(/(?:^|\s)@([^\s]*)$/);
  if (!match) {
    hideMentionMenu();
    return;
  }
  const query = match[1];
  if (activeMentionQuery === query) return;
  activeMentionQuery = query;
  fileMatches.hidden = true;
  vscode.postMessage({ type: "searchFiles", query });
}

function selectMention(item) {
  const cursor = prompt.selectionStart;
  const beforeCaret = prompt.value.slice(0, cursor);
  const match = beforeCaret.match(/(?:^|\s)@([^\s]*)$/);
  if (match) {
    const start = cursor - match[1].length - 1;
    prompt.value = `${prompt.value.slice(0, start)}${prompt.value.slice(cursor)}`;
    prompt.setSelectionRange(start, start);
  }
  const skillText = item.type === "skill"
    ? ({ "skill:explain": "Explain the relevant code and assumptions before proposing edits.", "skill:review": "Review the relevant changes for correctness and regressions.", "skill:test": "Identify and run focused tests for the requested change." })[item.path]
    : undefined;
  addAttachment({
    id: `${item.type}:${item.path}`,
    type: item.type,
    name: item.label,
    path: item.path,
    content: skillText
  });
  hideMentionMenu();
  updateComposerState();
  prompt.focus();
}

function appendInline(container, text) {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|<br\s*\/?>)/gi;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    container.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    const token = match[0];
    let node;
    if (/^(\*\*|__)/.test(token)) {
      node = document.createElement("strong");
      node.textContent = token.slice(2, -2);
    } else if (token[0] === "`") {
      node = document.createElement("code");
      node.textContent = token.slice(1, -1);
    } else if (/^<br/i.test(token)) {
      node = document.createElement("br");
    } else {
      node = document.createElement("em");
      node.textContent = token.slice(1, -1);
    }
    container.appendChild(node);
    cursor = match.index + token.length;
  }
  container.appendChild(document.createTextNode(text.slice(cursor)));
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isTableSeparator(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function renderTable(lines, start) {
  const headers = splitTableRow(lines[start]);
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const header of headers) {
    const cell = document.createElement("th");
    appendInline(cell, header);
    headerRow.appendChild(cell);
  }
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  let index = start + 2;
  while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
    const cells = splitTableRow(lines[index]);
    const row = document.createElement("tr");
    headers.forEach((_, cellIndex) => {
      const cell = document.createElement("td");
      appendInline(cell, cells[cellIndex] ?? "");
      row.appendChild(cell);
    });
    tbody.appendChild(row);
    index++;
  }
  table.appendChild(tbody);
  return { table, next: index };
}

function renderMarkdown(container, markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const codeLines = [];
      index++;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index++]);
      }
      if (index < lines.length) index++;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.appendChild(code);
      container.appendChild(pre);
      continue;
    }

    if (index + 1 < lines.length && line.includes("|") && isTableSeparator(lines[index + 1])) {
      const rendered = renderTable(lines, index);
      container.appendChild(rendered.table);
      index = rendered.next;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const element = document.createElement(`h${heading[1].length}`);
      appendInline(element, heading[2]);
      container.appendChild(element);
      index++;
      continue;
    }

    if (/^\s*(---+|___+|\*\*\*+)\s*$/.test(line)) {
      container.appendChild(document.createElement("hr"));
      index++;
      continue;
    }

    const listMatch = line.match(/^\s*([-*+]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[1]);
      const list = document.createElement(ordered ? "ol" : "ul");
      while (index < lines.length) {
        const itemMatch = lines[index].match(/^\s*([-*+]|\d+[.)])\s+(.+)$/);
        if (!itemMatch || /^\d/.test(itemMatch[1]) !== ordered) break;
        const item = document.createElement("li");
        appendInline(item, itemMatch[2]);
        list.appendChild(item);
        index++;
      }
      container.appendChild(list);
      continue;
    }

    const paragraph = document.createElement("p");
    appendInline(paragraph, line);
    index++;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s/.test(lines[index]) &&
      !/^\s*([-*+]|\d+[.)])\s+/.test(lines[index]) &&
      !lines[index].trim().startsWith("```")
    ) {
      paragraph.appendChild(document.createElement("br"));
      appendInline(paragraph, lines[index]);
      index++;
    }
    container.appendChild(paragraph);
  }
}

document.getElementById("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  if (generationActive) return;
  const text = prompt.value.trim();
  if (!text && attachedItems.length === 0) {
    return;
  }
  vscode.postMessage({ type: "send", text, attachments: attachedItems });
  prompt.value = "";
  resizePrompt();
  attachedItems = [];
  renderAttachments();
  hideMentionMenu();
  updateComposerState();
});

document.getElementById("undo").addEventListener("click", () => {
  vscode.postMessage({ type: "undo" });
});

document.getElementById("new-chat").addEventListener("click", () => {
  vscode.postMessage({ type: "newChat" });
});
document.getElementById("history-toggle").addEventListener("click", () => {
  historyDrawer.hidden = !historyDrawer.hidden;
});
document.getElementById("history-close").addEventListener("click", () => {
  historyDrawer.hidden = true;
});
document.getElementById("sidebar-toggle").addEventListener("click", openWorkspaceDrawer);
document.getElementById("folder-close").addEventListener("click", closeWorkspaceDrawer);
document.getElementById("drawer-backdrop").addEventListener("click", closeWorkspaceDrawer);
document.getElementById("current-folder").addEventListener("click", () => {
  if (!currentWorkspace) vscode.postMessage({ type: "openFolder" });
});
document.getElementById("folder-browse").addEventListener("click", () => {
  vscode.postMessage({ type: "openFolder" });
  closeWorkspaceDrawer();
});
document.getElementById("menu-toggle").addEventListener("click", (event) => {
  const menu = document.getElementById("header-menu");
  menu.hidden = !menu.hidden;
  event.currentTarget.setAttribute("aria-expanded", String(!menu.hidden));
});
document.getElementById("header-menu").addEventListener("click", (event) => {
  const action = event.target.closest("[data-menu-action]")?.dataset.menuAction;
  if (!action) return;
  document.getElementById("header-menu").hidden = true;
  if (action === "settings") openSettings();
  if (action === "clear") vscode.postMessage({ type: "clearChat" });
  if (action === "export") vscode.postMessage({ type: "exportChat" });
  if (action === "reload") vscode.postMessage({ type: "reload" });
});
document.getElementById("add-context").addEventListener("click", () => {
  const menu = document.getElementById("add-menu");
  menu.hidden = !menu.hidden;
});
document.getElementById("add-menu").addEventListener("click", (event) => {
  const attachKind = event.target.closest("[data-attach-kind]")?.dataset.attachKind;
  const skill = event.target.closest("[data-skill]")?.dataset.skill;
  document.getElementById("add-menu").hidden = true;
  if (attachKind) {
    vscode.postMessage({ type: "pickAttachments", kind: attachKind });
  }
  if (skill) {
    const workflows = {
      explain: "Explain the relevant code and assumptions before proposing edits.",
      review: "Review the relevant changes for correctness and regressions.",
      test: "Identify and run focused tests for the requested change."
    };
    addAttachment({
      id: `skill:skill:${skill}`,
      type: "skill",
      name: `${skill[0].toUpperCase()}${skill.slice(1)} workflow`,
      path: `skill:${skill}`,
      content: workflows[skill]
    });
  }
});
document.getElementById("stop").addEventListener("click", () => {
  vscode.postMessage({ type: "stop" });
});
document.querySelectorAll("[data-permission-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    vscode.postMessage({ type: "setPermissionMode", mode: button.dataset.permissionMode });
  });
});

prompt.addEventListener("input", () => {
  resizePrompt();
  updateComposerState();
  updateMentionSearch();
});
prompt.addEventListener("paste", (event) => { void handleImagePaste(event); });
prompt.addEventListener("click", updateMentionSearch);
prompt.addEventListener("keyup", updateMentionSearch);
prompt.addEventListener("keydown", (event) => {
  if (!fileMatches.hidden) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      mentionSelection = (mentionSelection + direction + mentionItems.length) % mentionItems.length;
      fileMatches.querySelectorAll(".file-match").forEach((button, index) => {
        button.classList.toggle("selected", index === mentionSelection);
        button.setAttribute("aria-selected", String(index === mentionSelection));
      });
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideMentionMenu();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (mentionItems[mentionSelection]) selectMention(mentionItems[mentionSelection]);
      return;
    }
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    document.getElementById("composer").requestSubmit();
  }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".picker-anchor")) document.getElementById("add-menu").hidden = true;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!imageLightbox.hidden) closeImageLightbox();
    if (!settingsDialog.hidden) closeSettings();
    closeWorkspaceDrawer();
    historyDrawer.hidden = true;
    document.getElementById("header-menu").hidden = true;
    document.getElementById("add-menu").hidden = true;
  }
});
updateComposerState();

window.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "status") {
    currentWorkspace = message.workspace ?? null;
    if (message.workspace) {
      currentFolder.textContent = `📁 ${message.workspace.name}`;
      currentFolder.title = message.workspace.path;
      currentFolder.dataset.hasWorkspace = "true";
      currentFolder.dataset.name = message.workspace.name;
      currentFolder.dataset.path = message.workspace.path;
    } else {
      currentFolder.textContent = "No Workspace";
      currentFolder.title = "";
      currentFolder.dataset.hasWorkspace = "false";
      currentFolder.dataset.name = "";
      currentFolder.dataset.path = "";
    }
    recentFolders = message.recentFolders ?? recentFolders;
    renderRecentFolders(recentFolders);
    if (message.permissionMode) {
      document.querySelectorAll("[data-permission-mode]").forEach((button) => {
        button.classList.toggle("selected", button.dataset.permissionMode === message.permissionMode);
      });
    }
    if (splashStatus?.isConnected) {
      splashStatus.textContent = message.configured
        ? "Agent ready — opening your workspace..."
        : "Provider setup needed — opening chat...";
      dismissSplashAfterReady();
    }
  } else if (message.type === "conversation") {
    replaceConversation(message.messages);
  } else if (message.type === "settingsData") {
    settingsProvider.value = message.provider;
    settingsModel.value = message.model;
    ollamaBaseUrl.value = message.ollamaBaseUrl;
    settingsApiKey.value = "";
    settingsApiKey.placeholder = message.apiKeyConfigured
      ? "Saved securely — enter to replace"
      : "Enter API key";
    settingsCodingModel.value = message.routing?.codingModel ?? "";
    settingsVisionModel.value = message.routing?.visionModel ?? "";
    settingsReasoningModel.value = message.routing?.reasoningModel ?? "";
    savedOllamaBaseUrl = message.ollamaBaseUrl;
    requestedOllamaBaseUrl = "";
    updateSettingsProviderVisibility();
    settingsMessage.textContent = "";
    settingsSaveButton.disabled = false;
  } else if (message.type === "settingsSaved") {
    settingsProvider.value = message.settings.provider;
    settingsModel.value = message.settings.model;
    ollamaBaseUrl.value = message.settings.ollamaBaseUrl;
    settingsApiKey.value = "";
    settingsCodingModel.value = message.settings.routing?.codingModel ?? "";
    settingsVisionModel.value = message.settings.routing?.visionModel ?? "";
    settingsReasoningModel.value = message.settings.routing?.reasoningModel ?? "";
    savedOllamaBaseUrl = message.settings.ollamaBaseUrl;
    requestedOllamaBaseUrl = "";
    updateSettingsProviderVisibility();
    settingsSaveButton.disabled = false;
    closeSettings();
  } else if (message.type === "settingsSaveError" || message.type === "settingsLoadError") {
    settingsSaveButton.disabled = false;
    settingsMessage.textContent = message.text;
    settingsMessage.classList.add("is-error");
  } else if (message.type === "ollamaBaseUrlSaved") {
    savedOllamaBaseUrl = message.baseUrl;
    requestedOllamaBaseUrl = "";
    ollamaBaseUrl.value = message.baseUrl;
    ollamaConnectionStatus.textContent = "Base URL saved.";
    ollamaConnectionStatus.classList.remove("is-error");
    ollamaConnectionStatus.classList.add("is-success");
  } else if (message.type === "ollamaBaseUrlError") {
    requestedOllamaBaseUrl = "";
    ollamaConnectionStatus.textContent = message.text;
    ollamaConnectionStatus.classList.remove("is-success");
    ollamaConnectionStatus.classList.add("is-error");
  } else if (message.type === "ollamaConnectionResult") {
    ollamaConnectionStatus.textContent = message.status;
    ollamaConnectionStatus.classList.toggle("is-success", Boolean(message.success));
    ollamaConnectionStatus.classList.toggle("is-error", message.success === false);
    if (message.baseUrl) {
      ollamaBaseUrl.value = message.baseUrl;
      savedOllamaBaseUrl = message.baseUrl;
      requestedOllamaBaseUrl = "";
    }
  } else if (message.type === "history") {
    renderHistory(message.sessions);
  } else if (message.type === "changes") {
    renderChanges(message);
  } else if (message.type === "approval") {
    renderApproval(message);
  } else if (message.type === "permissionMode") {
    document.querySelectorAll("[data-permission-mode]").forEach((button) => {
      button.classList.toggle("selected", button.dataset.permissionMode === message.mode);
    });
  } else if (message.type === "attachmentsAdded") {
    for (const item of message.items ?? []) addAttachment(item);
    prompt.focus();
  } else if (message.type === "undoAvailability") {
    document.getElementById("undo").disabled = !message.enabled;
  } else if (message.type === "copyResult") {
    const button = messages.querySelector(`[data-copy-id="${String(message.requestId).replace(/["\\]/g, "\\$&")}"]`);
    if (button && message.success) {
      button.textContent = "✓";
      button.title = "Copied";
      window.setTimeout(() => {
        if (button.isConnected) {
          button.textContent = "⧉";
          button.title = "Copy prompt";
        }
      }, 1400);
    } else if (!message.success) {
      addMessage("error", message.error || "Could not copy the prompt.");
    }
  } else if (message.type === "assistantDelta") {
    addStreamDelta(message);
  } else if (message.type === "user" || message.type === "assistant" ||
             message.type === "tool" || message.type === "error") {
    addMessage(message.type, message.text, message);
    if (message.type === "error") {
      dismissSplashAfterReady();
    }
  } else if (message.type === "toolResult") {
    const details = Array.from(messages.querySelectorAll("[data-tool-id]"))
      .find((element) => element.dataset.toolId === String(message.id));
    if (details) {
      const summary = details.querySelector("summary");
      if (summary) {
        summary.textContent = getToolStepLabel(details.dataset.toolName, Boolean(message.success), false);
      }
      const result = document.createElement("pre");
      result.className = "tool-result";
      result.textContent = `Result:\n${message.result}`;
      details.appendChild(result);
    }
  } else if (message.type === "thinking") {
    generationActive = Boolean(message.active);
    sendButton.hidden = generationActive;
    stopButton.hidden = !generationActive;
    updateComposerState();
    const existing = document.getElementById("thinking");
    if (message.active && !existing) {
      const element = document.createElement("div");
      element.id = "thinking";
      element.className = "message thinking";
      element.textContent = "Working...";
      messages.appendChild(element);
    } else if (!message.active) {
      existing?.remove();
    }
  } else if (message.type === "activity") {
    const element = document.getElementById("thinking");
    if (element) element.textContent = String(message.text ?? "Working...");
  } else if (message.type === "diff") {
    const card = document.createElement("div");
    card.className = "diff-card";
    const title = document.createElement("strong");
    title.textContent = "Review proposed edit";
    const path = document.createElement("div");
    path.className = "diff-path";
    path.textContent = message.path;
    const actions = document.createElement("div");
    actions.className = "diff-actions";
    const accept = document.createElement("button");
    accept.className = "accept";
    accept.textContent = "Accept";
    accept.addEventListener("click", () => {
      vscode.postMessage({ type: "acceptDiff", id: message.id });
      card.remove();
    });
    const reject = document.createElement("button");
    reject.className = "reject";
    reject.textContent = "Reject";
    reject.addEventListener("click", () => {
      vscode.postMessage({ type: "rejectDiff", id: message.id });
      card.remove();
    });
    actions.append(accept, reject);
    card.append(title, path, actions);
    messages.appendChild(card);
    messages.scrollTop = messages.scrollHeight;
  } else if (message.type === "fileMatches") {
    renderMentionMenu(message.items, message.query);
  }
});
