import * as vscode from "vscode";

export interface StoredChatMessage {
  type: "user" | "assistant" | "error" | "tool";
  text: string;
  attachments?: StoredChatAttachment[];
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
  result?: string;
  success?: boolean;
}

export interface StoredChatAttachment {
  id: string;
  name: string;
  type: "image";
  content: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredChatMessage[];
}

const sessionsKey = "noshahidevs.chatSessions";
const activeSessionKey = "noshahidevs.activeChatSession";
const sessionLimit = 50;

export class SessionHistory {
  private sessions: ChatSession[];
  private activeId: string | undefined;

  constructor(private readonly state: vscode.Memento) {
    this.sessions = state.get<ChatSession[]>(sessionsKey, []);
    this.activeId = state.get<string>(activeSessionKey);
  }

  list(): ChatSession[] {
    return [...this.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  current(): ChatSession | undefined {
    return this.sessions.find((session) => session.id === this.activeId);
  }

  async ensureCurrent(): Promise<ChatSession> {
    return this.current() ?? this.create();
  }

  async create(): Promise<ChatSession> {
    const now = Date.now();
    const session: ChatSession = {
      id: `chat-${now}-${Math.random().toString(36).slice(2, 8)}`,
      title: "New Chat",
      createdAt: now,
      updatedAt: now,
      messages: []
    };
    this.sessions.unshift(session);
    this.sessions = this.sessions.slice(0, sessionLimit);
    this.activeId = session.id;
    await this.persist();
    return session;
  }

  async load(id: string): Promise<ChatSession> {
    const session = this.sessions.find((item) => item.id === id);
    if (!session) {
      throw new Error("That chat session no longer exists.");
    }
    this.activeId = id;
    await this.persist();
    return session;
  }

  async append(message: StoredChatMessage, sessionId?: string): Promise<ChatSession> {
    const session = sessionId
      ? this.sessions.find((item) => item.id === sessionId)
      : await this.ensureCurrent();
    if (!session) {
      throw new Error("The chat session for this message no longer exists.");
    }
    session.messages.push(message);
    session.updatedAt = Date.now();
    if (message.type === "user" && session.title === "New Chat") {
      session.title = message.text.trim().replace(/\s+/g, " ").slice(0, 60) || "New Chat";
    }
    await this.persist();
    return session;
  }

  async addToolResult(id: string, result: string, success?: boolean, sessionId?: string): Promise<void> {
    const session = sessionId
      ? this.sessions.find((item) => item.id === sessionId)
      : await this.ensureCurrent();
    if (!session) {
      throw new Error("The chat session for this tool result no longer exists.");
    }
    const message = session.messages.find((item) => item.id === id);
    if (!message) {
      throw new Error("The tool call for this result no longer exists.");
    }
    message.result = result;
    if (success !== undefined) message.success = success;
    session.updatedAt = Date.now();
    await this.persist();
  }

  async clear(): Promise<ChatSession> {
    const session = await this.ensureCurrent();
    session.messages = [];
    session.title = "New Chat";
    session.updatedAt = Date.now();
    await this.persist();
    return session;
  }

  async delete(id: string): Promise<ChatSession | undefined> {
    this.sessions = this.sessions.filter((session) => session.id !== id);
    if (this.activeId === id) {
      this.activeId = undefined;
    }
    await this.persist();
    return this.current() ?? (this.sessions[0] ? this.load(this.sessions[0].id) : undefined);
  }

  private async persist(): Promise<void> {
    await this.state.update(sessionsKey, this.sessions);
    await this.state.update(activeSessionKey, this.activeId);
  }
}
