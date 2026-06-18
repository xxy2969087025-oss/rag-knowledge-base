import { getDb } from "@/lib/db";
import type { DocumentChunk } from "@/types";
import { buildVocabulary, createFallbackEmbedding, searchSimilar, semanticRerank, type SearchResult } from "@/lib/ai/embed";

export function embedDocument(docId: string, chunks: string[]) {
  const db = getDb();
  const existingTexts = db
    .prepare("SELECT content FROM document_chunks")
    .all()
    .map((r: unknown) => (r as { content: string }).content);
  const allTexts = [...existingTexts, ...chunks];
  const vocabulary = buildVocabulary(allTexts);

  const insert = db.prepare(
    "INSERT INTO document_chunks (id, doc_id, content, embedding, chunk_index) VALUES (?, ?, ?, ?, ?)"
  );

  if (existingTexts.length > 0 && vocabulary.length > 0) {
    const existing = db.prepare("SELECT id, content FROM document_chunks").all() as { id: string; content: string }[];
    const update = db.prepare("UPDATE document_chunks SET embedding = ? WHERE id = ?");
    const updateAll = db.transaction(() => {
      for (const row of existing) {
        const emb = createFallbackEmbedding(row.content, vocabulary);
        update.run(JSON.stringify(emb), row.id);
      }
    });
    updateAll();
  }

  const insertMany = db.transaction(() => {
    for (let i = 0; i < chunks.length; i++) {
      const embedding = createFallbackEmbedding(chunks[i], vocabulary);
      const id = `${docId}_chunk_${i}`;
      insert.run(id, docId, chunks[i], JSON.stringify(embedding), i);
    }
  });

  insertMany();
}

// Search across one or more knowledge bases
// Stage 1: TF-IDF broad retrieval → Stage 2: LLM semantic reranking
export async function searchChunks(
  kbIds: string | string[],
  query: string,
  topK: number = 5
): Promise<SearchResult[]> {
  const ids = Array.isArray(kbIds) ? kbIds : [kbIds];
  const db = getDb();

  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT dc.id, dc.doc_id as docId, dc.content, dc.embedding, dc.chunk_index as chunkIndex
       FROM document_chunks dc
       JOIN documents d ON dc.doc_id = d.id
       WHERE d.kb_id IN (${placeholders})
       ORDER BY d.created_at DESC
       LIMIT 500`
    )
    .all(...ids) as (Omit<DocumentChunk, "embedding"> & { embedding: string })[];

  if (rows.length === 0) return [];

  const allTexts = rows.map((r) => r.content);
  const vocabulary = buildVocabulary(allTexts);
  const queryEmbedding = createFallbackEmbedding(query, vocabulary);

  const parsed = rows.map((r) => ({
    id: r.id,
    docId: r.docId,
    content: r.content,
    embedding: JSON.parse(r.embedding) as number[],
    chunkIndex: r.chunkIndex,
  }));

  // Stage 1: TF-IDF broad retrieval (top 20)
  const candidates = searchSimilar(queryEmbedding, parsed, 20);

  // Stage 2: Semantic reranking via DeepSeek (top 5)
  return semanticRerank(query, candidates, topK);
}

export function deleteDocumentChunks(docId: string) {
  const db = getDb();
  db.prepare("DELETE FROM document_chunks WHERE doc_id = ?").run(docId);
}
