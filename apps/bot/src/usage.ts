import { AsyncLocalStorage } from "node:async_hooks";
import { aiUsage } from "@minuteflow/db";

/** Whose call an AI request is for, so the admin panel can count usage per user. */
export type UsageContext = {
  userId?: string;
  meetingId?: string;
  task: "transcribe" | "notes" | "translate";
  // The user's own Gemini key paid for Gemini requests.
  ownKey?: boolean;
};

export type Usage = {
  provider: "gemini" | "groq" | "deepgram";
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  /** Overrides the context's task, e.g. "translate" while writing notes. */
  task?: "transcribe" | "notes" | "translate";
};

const context = new AsyncLocalStorage<UsageContext>();

/** Runs `fn` with every AI request inside it counted for this user and meeting. */
export function withUsage<T>(ctx: UsageContext, fn: () => Promise<T>): Promise<T> {
  return context.run(ctx, fn);
}

/** Notes summaries call translate() with the same writer; this marks those requests as translations. */
export function asTask<T>(task: Usage["task"], fn: () => Promise<T>): Promise<T> {
  const ctx = context.getStore();
  return ctx ? context.run({ ...ctx, task: task ?? ctx.task }, fn) : fn();
}

/** Where usage rows go; tests swap it out. */
export const usageSink = {
  // Loaded on first use so the transcribers stay usable without the bot's config (their tests, the scripts).
  async save(row: typeof aiUsage.$inferInsert) {
    const { db } = await import("./db");
    await db.insert(aiUsage).values(row);
  },
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** Token counts from a Gemini generateContent reply. */
export function geminiTokens(body: unknown) {
  const u = (body as { usageMetadata?: Record<string, unknown> } | null)?.usageMetadata ?? {};
  // Thinking tokens are billed as output.
  return { inputTokens: n(u.promptTokenCount), outputTokens: n(u.candidatesTokenCount) + n(u.thoughtsTokenCount) };
}

/** Token counts from an OpenAI-compatible (Groq) chat completion. */
export function groqTokens(body: unknown) {
  const u = (body as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  return { inputTokens: n(u.prompt_tokens), outputTokens: n(u.completion_tokens) };
}

/**
 * Saves one request's usage. Requests outside withUsage (tests, the retranscribe script) aren't saved.
 * Never throws: a failed write must not fail the call's transcript or notes.
 */
export function recordUsage(usage: Usage) {
  const ctx = context.getStore();
  if (!ctx) return;
  usageSink
    .save({
      userId: ctx.userId ?? null,
      meetingId: ctx.meetingId ?? null,
      provider: usage.provider,
      model: usage.model,
      task: usage.task ?? ctx.task,
      inputTokens: n(usage.inputTokens),
      outputTokens: n(usage.outputTokens),
      audioSeconds: n(usage.audioSeconds),
      ownKey: usage.provider === "gemini" && Boolean(ctx.ownKey),
    })
    .catch((err: unknown) => console.error(`[usage] Couldn't save ${usage.provider} usage: ${err}`));
}
