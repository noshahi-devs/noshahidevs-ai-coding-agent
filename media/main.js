const vscode = acquireVsCodeApi();
const messages = document.getElementById("messages");
const prompt = document.getElementById("prompt");
const fileMatches = document.getElementById("fileMatches");

function addMessage(type, text, metadata = {}) {
  document.querySelector(".welcome")?.remove();
  const element = document.createElement("div");
  element.className = `message ${type}`;
  if (type === "assistant") {
    element.classList.add("markdown");
    renderMarkdown(element, String(text ?? ""));
  } else if (type === "tool" && text == null) {
    element.textContent = `Tool · ${metadata.name}\n${JSON.stringify(metadata.args ?? {}, null, 2)}`;
  } else {
    element.textContent = String(text ?? "");
  }
  messages.appendChild(element);
  messages.scrollTop = messages.scrollHeight;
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
  const text = prompt.value.trim();
  if (!text) {
    return;
  }
  vscode.postMessage({ type: "send", text });
  prompt.value = "";
  fileMatches.style.display = "none";
});

document.getElementById("configure").addEventListener("click", () => {
  vscode.postMessage({ type: "configure" });
});

document.getElementById("undo").addEventListener("click", () => {
  vscode.postMessage({ type: "undo" });
});

prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    document.getElementById("composer").requestSubmit();
  }
  if (prompt.value.includes("@") && event.key.length === 1) {
    const token = prompt.value.split("@").pop()?.split(/\s/)[0] ?? "";
    vscode.postMessage({ type: "searchFiles", query: token });
  }
});

window.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "status") {
    const status = document.getElementById("status");
    status.replaceChildren();
    const dot = document.createElement("span");
    dot.className = `dot${message.configured ? "" : " error"}`;
    const label = document.createElement("span");
    label.textContent = `${message.provider} · ${message.model}${message.configured ? "" : " · API key required"}`;
    status.append(dot, label);
  } else if (message.type === "user" || message.type === "assistant" ||
             message.type === "tool" || message.type === "error") {
    addMessage(message.type, message.text, message);
  } else if (message.type === "thinking") {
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
    if (!message.files || message.files.length === 0) {
      fileMatches.style.display = "none";
      return;
    }
    fileMatches.innerHTML = "";
    for (const file of message.files) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "file-match";
      button.textContent = file;
      button.addEventListener("click", () => {
        const cursor = prompt.selectionStart;
        const before = prompt.value.slice(0, cursor);
        const after = prompt.value.slice(cursor);
        const replaced = before.replace(/@[^\s]*$/, `@${file} `) + after;
        prompt.value = replaced;
        fileMatches.style.display = "none";
        prompt.focus();
      });
      fileMatches.appendChild(button);
    }
    fileMatches.style.display = "block";
  }
});
