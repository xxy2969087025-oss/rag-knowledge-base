"use client";

import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import type { Document as DocType, ChatMessage, Source, KnowledgeBase } from "@/types";

export default function KBDetailPage() {
  const params = useParams<{ id: string }>();
  const kbId = params.id;

  const [documents, setDocuments] = useState<DocType[]>([]);
  const [allKbs, setAllKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbIds, setSelectedKbIds] = useState<string[]>([kbId]);
  const [showKbSelector, setShowKbSelector] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const currentAssistantRef = useRef("");

  useEffect(() => {
    fetchDocuments();
    fetchAllKbs();
  }, [kbId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function fetchAllKbs() {
    try {
      const res = await fetch("/api/knowledge-bases");
      const data = await res.json();
      setAllKbs(data);
    } catch { /* ignore */ }
  }

  async function fetchDocuments() {
    try {
      const res = await fetch(`/api/knowledge-bases/${kbId}/documents`);
      const data = await res.json();
      setDocuments(data);
    } catch {
      setError("Failed to load documents");
    } finally {
      setLoading(false);
    }
  }

  function toggleKb(id: string) {
    setSelectedKbIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev; // Must keep at least one
        return prev.filter((k) => k !== id);
      }
      return [...prev, id];
    });
  }

  const selectedKbNames = allKbs
    .filter((kb) => selectedKbIds.includes(kb.id))
    .map((kb) => kb.name)
    .join(", ");

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/knowledge-bases/${kbId}/documents`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error);
      }

      await fetchDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDeleteDocument(docId: string) {
    await fetch(`/api/knowledge-bases/${kbId}/documents/${docId}`, {
      method: "DELETE",
    });
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  }

  function buildHistory() {
    return messages
      .filter((m) => m.content && m.content.length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim() || answering) return;

    const q = question.trim();
    setQuestion("");
    setError("");

    const userMsg: ChatMessage = { role: "user", content: q };
    setMessages((prev) => [...prev, userMsg]);
    setAnswering(true);

    const assistantMsg: ChatMessage = {
      role: "assistant",
      content: "",
      sources: [],
    };
    setMessages((prev) => [...prev, assistantMsg]);
    currentAssistantRef.current = "";

    try {
      const history = buildHistory();

      const res = await fetch(`/api/knowledge-bases/${kbId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          kbIds: selectedKbIds,
          history,
        }),
      });

      const sourcesHeader = res.headers.get("X-Sources");
      const sources: Source[] = sourcesHeader ? JSON.parse(sourcesHeader) : [];

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream");

      const decoder = new TextDecoder();
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        fullText += decoder.decode(value, { stream: true });
        currentAssistantRef.current = fullText;

        setMessages((prev) => {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            content: fullText,
            sources,
          };
          return updated;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed");
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          content: currentAssistantRef.current || "Sorry, an error occurred.",
        };
        return updated;
      });
    } finally {
      setAnswering(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <a
        href="/"
        className="text-sm text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 mb-4 inline-block"
      >
        &larr; Back to Knowledge Bases
      </a>

      {error && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-400 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Documents panel */}
        <div className="lg:col-span-1">
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold">Documents</h2>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="px-3 py-1 text-sm bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {uploading ? "Uploading..." : "+ Upload"}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.md,.txt,.docx"
              onChange={handleUpload}
              className="hidden"
            />

            {/* KB selector */}
            <div className="mb-4">
              <button
                onClick={() => setShowKbSelector(!showKbSelector)}
                className="w-full text-xs text-left px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="text-zinc-500 truncate">
                  Searching: {selectedKbNames}
                </span>
                <span className="text-zinc-400 ml-1 shrink-0">
                  {showKbSelector ? "▲" : "▼"}
                </span>
              </button>

              {showKbSelector && (
                <div className="mt-1 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2 space-y-1 max-h-40 overflow-y-auto">
                  {allKbs.map((kb) => (
                    <label
                      key={kb.id}
                      className="flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedKbIds.includes(kb.id)}
                        onChange={() => toggleKb(kb.id)}
                        className="rounded"
                      />
                      <span className="truncate">{kb.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {loading ? (
              <p className="text-sm text-zinc-400">Loading...</p>
            ) : documents.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No documents yet. Upload PDF, Markdown, TXT, or DOCX files.
              </p>
            ) : (
              <ul className="space-y-2">
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between text-sm p-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <span className="truncate flex-1 min-w-0">
                      <span className="text-zinc-500 mr-1">
                        {doc.fileType === "pdf" ? "📄" : doc.fileType === "md" ? "📝" : doc.fileType === "docx" ? "📃" : "📋"}
                      </span>
                      {doc.filename}
                    </span>
                    <button
                      onClick={() => handleDeleteDocument(doc.id)}
                      className="ml-2 text-red-400 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      &times;
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right: Chat panel */}
        <div className="lg:col-span-2">
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 flex flex-col h-[600px]">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Chat with your documents</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {selectedKbIds.length > 1
                    ? `Cross-searching ${selectedKbIds.length} knowledge bases`
                    : "Ask questions about the content in this knowledge base"}
                </p>
              </div>
              {messages.length > 0 && (
                <button
                  onClick={() => setMessages([])}
                  className="px-2 py-1 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 && (
                <div className="text-center text-zinc-400 py-16">
                  <p className="text-lg mb-2">Ask a question about your documents</p>
                  <p className="text-sm">
                    Upload documents first, then ask anything about their content
                  </p>
                </div>
              )}

              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 ${
                      msg.role === "user"
                        ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                        : "bg-zinc-100 dark:bg-zinc-800"
                    }`}
                  >
                    <div className="whitespace-pre-wrap text-sm leading-relaxed">
                      {msg.content || (answering && i === messages.length - 1 ? "Thinking..." : "")}
                    </div>

                    {msg.sources && msg.sources.length > 0 && i === messages.length - 1 && msg.content && (
                      <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-700">
                        <p className="text-xs font-medium text-zinc-500 mb-2">Sources:</p>
                        <div className="space-y-1.5">
                          {msg.sources.map((s, j) => (
                            <div key={j} className="text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-900 rounded-lg p-2">
                              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                                [{j + 1}] {s.documentName}
                              </span>
                              {s.kbName && (
                                <span className="text-zinc-400 ml-1">· {s.kbName}</span>
                              )}
                              <span className="text-zinc-400 ml-2">
                                (score: {s.score.toFixed(3)})
                              </span>
                              <p className="mt-0.5 text-zinc-400 line-clamp-2">{s.content}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleAsk}
              className="p-4 border-t border-zinc-200 dark:border-zinc-800"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={
                    documents.length === 0 && selectedKbIds.length === 1
                      ? "Upload documents to start asking questions..."
                      : selectedKbIds.length > 1
                      ? `Ask across ${selectedKbIds.length} knowledge bases...`
                      : "Ask a question about your documents..."
                  }
                  disabled={answering}
                  className="flex-1 px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={answering || !question.trim()}
                  className="px-4 py-2 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {answering ? "..." : "Send"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
