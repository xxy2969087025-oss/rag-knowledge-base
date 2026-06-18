import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY environment variable is not set");
    }
    client = new Anthropic({ apiKey });
  }
  return client;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface SearchResult {
  content: string;
  docId: string;
  chunkIndex: number;
  score: number;
}

export function searchSimilar(
  queryEmbedding: number[],
  chunks: { id: string; docId: string; content: string; embedding: number[]; chunkIndex: number }[],
  topK: number = 5
): SearchResult[] {
  return chunks
    .map((chunk) => ({
      content: chunk.content,
      docId: chunk.docId,
      chunkIndex: chunk.chunkIndex,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

// TF-IDF style embedding
export function createFallbackEmbedding(
  text: string,
  vocabulary: string[]
): number[] {
  const words = text.toLowerCase().split(/\W+/).filter(Boolean);
  return vocabulary.map((term) => {
    const count = words.filter((w) => w === term).length;
    return count / Math.max(words.length, 1);
  });
}

export function buildVocabulary(texts: string[]): string[] {
  const wordFreq = new Map<string, number>();
  for (const text of texts) {
    const words = text.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    for (const word of words) {
      wordFreq.set(word, (wordFreq.get(word) || 0) + 1);
    }
  }
  return [...wordFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 1000)
    .map(([word]) => word);
}

// Stage 2: Semantic reranking via DeepSeek API
export async function semanticRerank(
  query: string,
  candidates: SearchResult[],
  topK: number = 5
): Promise<SearchResult[]> {
  if (candidates.length <= topK) return candidates;

  const apiKey = process.env.DEEPSEEK_API_KEY || process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === "your-api-key-here") return candidates.slice(0, topK);

  const candidatesText = candidates
    .map((c, i) => `[${i}] ${c.content.slice(0, 500)}`)
    .join("\n---\n");

  const prompt = `Given the question: "${query}"

Rank the following text passages by how relevant they are to answering the question. Return ONLY the passage numbers in order of relevance (most relevant first), separated by commas. Example: 3,7,1,5,2

Passages:
${candidatesText}`;

  try {
    const resp = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 200,
        temperature: 0,
      }),
    });

    if (!resp.ok) return candidates.slice(0, topK);

    const data = await resp.json();
    const content: string = data.choices?.[0]?.message?.content || "";

    const indices = content
      .split(/[,\s]+/)
      .map((s: string) => parseInt(s))
      .filter((n: number) => !isNaN(n) && n >= 0 && n < candidates.length);

    // Deduplicate while preserving order
    const seen = new Set<number>();
    const ranked: SearchResult[] = [];
    for (const idx of indices) {
      if (!seen.has(idx)) {
        seen.add(idx);
        ranked.push(candidates[idx]);
      }
    }

    // Append any missed candidates at the end
    for (let i = 0; i < candidates.length; i++) {
      if (!seen.has(i)) ranked.push(candidates[i]);
    }

    return ranked.slice(0, topK);
  } catch {
    return candidates.slice(0, topK);
  }
}

export { getClient, cosineSimilarity };
