import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(process.env, {
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://unused",
  REDIS_URL: process.env.REDIS_URL ?? "redis://unused",
  STORAGE_DIR: process.env.STORAGE_DIR ?? "/tmp",
  CHROME_PATH: process.env.CHROME_PATH ?? "/unused",
});

const saved: Record<string, unknown>[] = [];
beforeEach(async () => {
  const { usageSink } = await import("./usage");
  usageSink.save = async (row) => void saved.push(row);
});

afterEach(() => {
  saved.length = 0;
});

describe("AI usage", () => {
  it("reads Gemini and Groq token counts", async () => {
    const { geminiTokens, groqTokens } = await import("./usage");
    expect(geminiTokens({ usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 300, thoughtsTokenCount: 50 } })).toEqual({
      inputTokens: 1200,
      outputTokens: 350,
    });
    expect(geminiTokens({})).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(groqTokens({ usage: { prompt_tokens: 900, completion_tokens: 120, total_tokens: 1020 } })).toEqual({
      inputTokens: 900,
      outputTokens: 120,
    });
  });

  it("saves usage for the user and meeting it runs for, and nothing outside a call", async () => {
    const { asTask, recordUsage, withUsage } = await import("./usage");
    recordUsage({ provider: "groq", model: "m", inputTokens: 5 });
    expect(saved).toEqual([]);

    await withUsage({ userId: "u1", meetingId: "m1", task: "notes", ownKey: true }, async () => {
      recordUsage({ provider: "groq", model: "gpt", inputTokens: 10, outputTokens: 2 });
      await asTask("translate", async () => recordUsage({ provider: "gemini", model: "flash", inputTokens: 7.4 }));
    });
    expect(saved).toEqual([
      expect.objectContaining({ userId: "u1", meetingId: "m1", provider: "groq", task: "notes", inputTokens: 10, outputTokens: 2, ownKey: false }),
      expect.objectContaining({ provider: "gemini", task: "translate", inputTokens: 7, outputTokens: 0, ownKey: true }),
    ]);
  });

  it("counts a Groq notes request's tokens", async () => {
    const { groq } = await import("./summarize");
    const { withUsage } = await import("./usage");
    vi.stubGlobal("fetch", async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify({ summary: "Hi" }) } }],
        usage: { prompt_tokens: 400, completion_tokens: 50 },
      }),
    );
    try {
      await withUsage({ userId: "u2", task: "notes" }, () =>
        groq("key", "openai/gpt-oss-120b").summarize({ segments: [{ speaker: "A", startMs: 0, endMs: 1, text: "hello" }] }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
    expect(saved).toEqual([expect.objectContaining({ userId: "u2", provider: "groq", model: "openai/gpt-oss-120b", inputTokens: 400, outputTokens: 50 })]);
  });
});
