export interface KnowledgeBase {
  id: string;
  name: string;
  createdAt: string;
  documentCount?: number;
}

export interface Document {
  id: string;
  kbId: string;
  filename: string;
  fileType: string;
  content: string;
  createdAt: string;
}

export interface DocumentChunk {
  id: string;
  docId: string;
  content: string;
  embedding: number[];
  chunkIndex: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
}

export interface Source {
  documentName: string;
  kbName?: string;
  chunkIndex: number;
  content: string;
  score: number;
}

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}
