import { getDb } from "@/lib/db";
import { v4 as uuid } from "uuid";

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, name, created_at as createdAt FROM knowledge_bases ORDER BY created_at DESC")
    .all() as { id: string; name: string; createdAt: string }[];

  return Response.json(rows);
}

export async function POST(request: Request) {
  const { name } = await request.json();

  if (!name || typeof name !== "string" || name.trim().length === 0) {
    return Response.json({ error: "Name is required" }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  db.prepare("INSERT INTO knowledge_bases (id, name) VALUES (?, ?)").run(id, name.trim());

  const row = db
    .prepare("SELECT id, name, created_at as createdAt FROM knowledge_bases WHERE id = ?")
    .get(id) as { id: string; name: string; createdAt: string };

  return Response.json(row, { status: 201 });
}
