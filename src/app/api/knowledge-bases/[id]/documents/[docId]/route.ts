import { getDb } from "@/lib/db";
import { deleteDocumentChunks } from "@/lib/vector";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const { docId } = await context.params;
  const db = getDb();

  deleteDocumentChunks(docId);
  db.prepare("DELETE FROM documents WHERE id = ?").run(docId);

  return Response.json({ success: true });
}
