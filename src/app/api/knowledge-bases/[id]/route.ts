import { getDb } from "@/lib/db";
import { deleteDocumentChunks } from "@/lib/vector";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();

  // Delete chunks first
  const docs = db.prepare("SELECT id FROM documents WHERE kb_id = ?").all(id) as { id: string }[];
  for (const doc of docs) {
    deleteDocumentChunks(doc.id);
  }

  // Cascade will handle documents
  db.prepare("DELETE FROM knowledge_bases WHERE id = ?").run(id);

  return Response.json({ success: true });
}
