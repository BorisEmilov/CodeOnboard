import { RedisService } from "../../RedisService.js";
import { UsageRepository } from "./usage.repository.js";

export interface UsageRecord {
  userId: string;
  model: string;
  kind: "chat" | "embedding";
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  createdAt: Date;
}

export class UsageService {

    constructor(
        private readonly usageRepo: UsageRepository,
        private readonly redis: RedisService
    ){}
    
}

/* CORE IDEA

const PRICING: Record<string, { input: number; output: number }> = {
  "grok-4-1-fast": { input: 0.2, output: 0.5 }, // ejemplo, verifica los precios actuales
};

export async function chatWithTracking(userId: string, messages: any[]) {
  const model = "grok-4-1-fast";

  // (opcional) pre-check con la estimación local
  const estimated = estimatePromptTokens(messages);
  await assertUserHasBudget(userId, estimated);

  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.XAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages }),
  });
  const data = await res.json();

  // Conteo REAL devuelto por la API
  const { prompt_tokens, completion_tokens } = data.usage;
  const p = PRICING[model];
  const cost = (prompt_tokens * p.input + completion_tokens * p.output) / 1_000_000;

  await saveUsage({
    userId, model, kind: "chat",
    inputTokens: prompt_tokens,
    outputTokens: completion_tokens,
    costUsd: cost,
    createdAt: new Date(),
  });

  return data.choices[0].message.content;
}
  
*/