export function chunkText(
  text: string,
  chunkSize: number = 800,
  overlap: number = 100
): string[] {
  const chunks: string[] = [];

  // Try to split by paragraphs first
  const paragraphs = text.split(/\n\s*\n/);
  let currentChunk = "";

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (currentChunk.length + trimmed.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      currentChunk = trimmed;
    } else {
      currentChunk = currentChunk
        ? currentChunk + "\n\n" + trimmed
        : trimmed;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  // If any chunk is still too large, split by fixed size with overlap
  const finalChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length <= chunkSize) {
      finalChunks.push(chunk);
    } else {
      // Split long chunks with overlap
      let start = 0;
      while (start < chunk.length) {
        const end = Math.min(start + chunkSize, chunk.length);
        finalChunks.push(chunk.slice(start, end));
        start += chunkSize - overlap;
      }
    }
  }

  // Filter out near-empty chunks
  return finalChunks.filter((c) => c.trim().length > 10);
}
