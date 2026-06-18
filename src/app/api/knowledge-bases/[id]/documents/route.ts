import { getDb } from "@/lib/db";
import { parseFile } from "@/lib/documents/parse";
import { chunkText } from "@/lib/documents/chunk";
import { embedDocument } from "@/lib/vector";
import { v4 as uuid } from "uuid";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();

  const rows = db
    .prepare("SELECT id, kb_id as kbId, filename, file_type as fileType, created_at as createdAt FROM documents WHERE kb_id = ? ORDER BY created_at DESC")
    .all(id) as { id: string; kbId: string; filename: string; fileType: string; createdAt: string }[];

  return Response.json(rows);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const formData = await request.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return Response.json({ error: "No file provided" }, { status: 400 });
  }

  const allowedTypes = ["pdf", "md", "txt", "docx"];
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!allowedTypes.includes(ext)) {
    return Response.json({ error: `File type .${ext} not supported. Allowed: ${allowedTypes.join(", ")}` }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const content = await parseFile(buffer, file.name);

    if (!content || content.trim().length === 0) {
      return Response.json({ error: "Could not extract text from file" }, { status: 400 });
    }

    const db = getDb();
    const docId = uuid();

    db.prepare(
      "INSERT INTO documents (id, kb_id, filename, file_type, content) VALUES (?, ?, ?, ?, ?)"
    ).run(docId, id, file.name, ext, content);

    // Process: chunk + embed
    const chunks = chunkText(content);
    if (chunks.length > 0) {
      embedDocument(docId, chunks);
    }

    const doc = db
      .prepare("SELECT id, kb_id as kbId, filename, file_type as fileType, created_at as createdAt FROM documents WHERE id = ?")
      .get(docId) as { id: string; kbId: string; filename: string; fileType: string; createdAt: string };

    return Response.json({ ...doc, chunkCount: chunks.length }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}
