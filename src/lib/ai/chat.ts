import Anthropic from "@anthropic-ai/sdk";
import type { Source, ConversationTurn } from "@/types";

type Provider = "anthropic" | "deepseek";

function detectProvider(): Provider {
  if (process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY !== "your-api-key-here") {
    return "deepseek";
  }
  if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== "your-api-key-here") {
    return "anthropic";
  }
  throw new Error("No API key configured. Set DEEPSEEK_API_KEY or ANTHROPIC_API_KEY in .env.local");
}

function buildSystemPrompt(): string {
  return `You are a helpful knowledge base assistant. Answer the user's question based ONLY on the provided context.
If the context doesn't contain enough information to answer the question, say "I don't have enough information to answer this question based on the provided documents."
Always cite your sources using the source numbers in brackets, like [1], [2], etc.
Be concise and accurate. Do not make up information.`;
}

function buildMessages(
  question: string,
  sources: Source[],
  history?: ConversationTurn[]
): { role: string; content: string }[] {
  const contextText = sources
    .map(
      (s, i) =>
        `[Source ${i + 1}] Document: ${s.documentName}${s.kbName ? ` (KB: ${s.kbName})` : ""}\n${s.content}`
    )
    .join("\n\n---\n\n");

  const contextBlock = `Context:\n\n${contextText}\n\n---\n\nQuestion: ${question}\n\nPlease answer the question based on the provided context. Remember to cite sources with [number].`;

  const messages: { role: string; content: string }[] = [];

  // Include recent conversation history for context
  if (history && history.length > 0) {
    const recentHistory = history.slice(-10); // Last 10 turns
    for (const turn of recentHistory) {
      messages.push({ role: turn.role, content: turn.content });
    }
  }

  messages.push({ role: "user", content: contextBlock });
  return messages;
}

async function generateWithAnthropic(
  systemPrompt: string,
  messages: { role: string; content: string }[]
): Promise<ReadableStream> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    system: systemPrompt,
    messages: messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
    stream: true,
  });

  return new ReadableStream({
    async start(controller) {
      try {
        for await (const event of response) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            controller.enqueue(new TextEncoder().encode(event.delta.text));
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

async function generateWithDeepSeek(
  systemPrompt: string,
  messages: { role: string; content: string }[]
): Promise<ReadableStream> {
  const apiKey = process.env.DEEPSEEK_API_KEY;

  const apiMessages = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const resp = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: apiMessages,
      max_tokens: 1024,
      stream: true,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`DeepSeek API error ${resp.status}: ${err}`);
  }

  const reader = resp.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();

  return new ReadableStream({
    async start(controller) {
      try {
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data: ")) continue;

            const data = trimmed.slice(6);
            if (data === "[DONE]") {
              controller.close();
              return;
            }

            try {
              const parsed = JSON.parse(data);
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) {
                controller.enqueue(new TextEncoder().encode(content));
              }
            } catch {
              // skip unparseable lines
            }
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

export async function generateAnswer(
  question: string,
  sources: Source[],
  history?: ConversationTurn[]
): Promise<ReadableStream> {
  const provider = detectProvider();
  const systemPrompt = buildSystemPrompt();
  const messages = buildMessages(question, sources, history);

  if (provider === "deepseek") {
    return generateWithDeepSeek(systemPrompt, messages);
  }
  return generateWithAnthropic(systemPrompt, messages);
}

export { detectProvider };
