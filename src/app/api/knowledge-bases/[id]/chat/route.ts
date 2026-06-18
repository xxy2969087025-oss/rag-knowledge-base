import { getDb } from "@/lib/db";
import { searchChunks } from "@/lib/vector";
import { generateAnswer } from "@/lib/ai/chat";
import type { Source, ConversationTurn } from "@/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { question, kbIds, history } = await request.json();

  if (!question || typeof question !== "string" || question.trim().length === 0) {
    return Response.json({ error: "Question is required" }, { status: 400 });
  }

  const db = getDb();

  // Support multi-KB search: use kbIds if provided, otherwise fall back to single id
  const searchIds: string[] = kbIds && Array.isArray(kbIds) && kbIds.length > 0
    ? kbIds
    : [id];

  // Validate all KBs exist
  for (const searchId of searchIds) {
    const kb = db.prepare("SELECT id, name FROM knowledge_bases WHERE id = ?").get(searchId) as { id: string; name: string } | undefined;
    if (!kb) {
      return Response.json({ error: `Knowledge base ${searchId} not found` }, { status: 404 });
    }
  }

  // Search with two-stage retrieval: TF-IDF → semantic reranking
  const results = await searchChunks(searchIds, question.trim(), 5);

  if (results.length === 0) {
    const kbList = searchIds.map((kid) => {
      const kb = db.prepare("SELECT name FROM knowledge_bases WHERE id = ?").get(kid) as { name: string } | undefined;
      return kb?.name || kid;
    }).join(", ");
    return Response.json({
      answer: `No relevant documents found in: ${kbList}. Please upload some documents first.`,
      sources: [],
    });
  }

  // Build sources with document + KB names
  const sources: Source[] = results.map((r) => {
    const doc = db.prepare(
      "SELECT d.filename, kb.name as kbName FROM documents d JOIN knowledge_bases kb ON d.kb_id = kb.id WHERE d.id = ?"
    ).get(r.docId) as { filename: string; kbName: string } | undefined;
    return {
      documentName: doc?.filename || "Unknown",
      kbName: doc?.kbName,
      chunkIndex: r.chunkIndex,
      content: r.content.slice(0, 300) + (r.content.length > 300 ? "..." : ""),
      score: r.score,
    };
  });

  // Validate history format
  const conversationHistory: ConversationTurn[] = [];
  if (Array.isArray(history)) {
    for (const turn of history) {
      if (
        turn &&
        (turn.role === "user" || turn.role === "assistant") &&
        typeof turn.content === "string"
      ) {
        conversationHistory.push({ role: turn.role, content: turn.content });
      }
    }
  }

  // Generate streaming answer with conversation history
  const stream = await generateAnswer(question.trim(), sources, conversationHistory);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Sources": JSON.stringify(sources),
    },
  });
}
