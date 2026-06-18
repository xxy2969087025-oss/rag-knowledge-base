"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { KnowledgeBase } from "@/types";

export default function HomePage() {
  const router = useRouter();
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchKbs();
  }, []);

  async function fetchKbs() {
    try {
      const res = await fetch("/api/knowledge-bases");
      const data = await res.json();
      // Fetch document counts
      const withCounts = await Promise.all(
        data.map(async (kb: KnowledgeBase) => {
          try {
            const docsRes = await fetch(`/api/knowledge-bases/${kb.id}/documents`);
            const docs = await docsRes.json();
            return { ...kb, documentCount: docs.length };
          } catch {
            return { ...kb, documentCount: 0 };
          }
        })
      );
      setKbs(withCounts);
    } catch {
      setError("Failed to load knowledge bases");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError("");

    try {
      const res = await fetch("/api/knowledge-bases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error);
      }
      await fetchKbs();
      setName("");
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this knowledge base and all its documents?")) return;

    try {
      await fetch(`/api/knowledge-bases/${id}`, { method: "DELETE" });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setKbs((prev) => prev.filter((kb) => kb.id !== id));
    } catch {
      setError("Failed to delete");
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleCrossSearch() {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds).join(",");
    const firstId = Array.from(selectedIds)[0];
    // Navigate to first KB but pass all selected IDs as query param
    router.push(`/kb/${firstId}?crossKbs=${ids}`);
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold">Knowledge Bases</h1>
          <p className="text-zinc-500 dark:text-zinc-400 mt-1">
            Upload documents and ask AI questions about them
          </p>
        </div>
        <div className="flex gap-2">
          {selectedIds.size > 0 && (
            <button
              onClick={handleCrossSearch}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg font-medium text-sm hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Cross-Search {selectedIds.size} KB{selectedIds.size > 1 ? "s" : ""}
            </button>
          )}
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-lg font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            + New Knowledge Base
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-400 rounded-lg text-sm">
          {error}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-semibold mb-4">Create Knowledge Base</h2>
            <form onSubmit={handleCreate}>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Knowledge base name..."
                className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg bg-transparent focus:outline-none focus:ring-2 focus:ring-zinc-400"
                autoFocus
              />
              <div className="flex gap-2 justify-end mt-4">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !name.trim()}
                  className="px-4 py-2 text-sm bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-lg font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? "Creating..." : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center text-zinc-400 py-12">Loading...</div>
      ) : kbs.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-zinc-400 mb-4">No knowledge bases yet</p>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-lg font-medium cursor-pointer"
          >
            Create your first knowledge base
          </button>
        </div>
      ) : (
        <div className="grid gap-3">
          {kbs.map((kb) => (
            <div
              key={kb.id}
              className="flex items-center gap-3 p-4 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
            >
              {/* Checkbox */}
              <input
                type="checkbox"
                checked={selectedIds.has(kb.id)}
                onChange={() => toggleSelect(kb.id)}
                className="w-4 h-4 rounded cursor-pointer"
              />

              {/* Content */}
              <a href={`/kb/${kb.id}`} className="flex-1 min-w-0">
                <h3 className="font-medium truncate">{kb.name}</h3>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {kb.documentCount !== undefined
                    ? `${kb.documentCount} document${kb.documentCount !== 1 ? "s" : ""} · `
                    : ""}
                  Created {new Date(kb.createdAt).toLocaleDateString()}
                </p>
              </a>

              <button
                onClick={(e) => {
                  e.preventDefault();
                  handleDelete(kb.id);
                }}
                className="px-3 py-1 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-950 rounded-lg cursor-pointer shrink-0"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
