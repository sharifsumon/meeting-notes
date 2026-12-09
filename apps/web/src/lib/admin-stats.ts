import "server-only";
import { aiUsage, botSessions, users } from "@minuteflow/db";
import { type AnyColumn, and, count, desc, eq, gte, isNotNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";

export const RANGES = [
  { id: "7", label: "Last 7 days", days: 7 },
  { id: "30", label: "Last 30 days", days: 30 },
  { id: "all", label: "All time", days: null },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];

const DAY_MS = 24 * 60 * 60 * 1000;
const total = (col: SQL | AnyColumn) => sql<number>`coalesce(sum(${col}), 0)`.mapWith(Number);

export async function userStats() {
  const now = Date.now();
  const since = (days: number) => sql<number>`count(*) filter (where ${users.createdAt} >= ${new Date(now - days * DAY_MS).toISOString()}::timestamptz)`.mapWith(Number);
  const [row] = await db()
    .select({
      total: count(),
      last7: since(7),
      last30: since(30),
      consented: sql<number>`count(${users.consentedAt})`.mapWith(Number),
      ownKey: sql<number>`count(${users.geminiApiKey})`.mapWith(Number),
    })
    .from(users);
  const latest = await db()
    .select({ name: users.name, email: users.email, createdAt: users.createdAt, consentedAt: users.consentedAt })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(10);
  return { ...row!, latest };
}

/** AI usage in the range: totals, a breakdown by service and model, and the users who used most. */
export async function usageStats(range: RangeId) {
  const days = RANGES.find((r) => r.id === range)?.days ?? null;
  const inRange = days ? gte(aiUsage.createdAt, new Date(Date.now() - days * DAY_MS)) : undefined;
  const tokens = sql`${aiUsage.inputTokens} + ${aiUsage.outputTokens}`;

  const [totals] = await db()
    .select({
      requests: count(),
      inputTokens: total(aiUsage.inputTokens),
      outputTokens: total(aiUsage.outputTokens),
      audioSeconds: total(aiUsage.audioSeconds),
      ownKeyTokens: total(sql`case when ${aiUsage.ownKey} then ${tokens} else 0 end`),
    })
    .from(aiUsage)
    .where(inRange);

  const byModel = await db()
    .select({
      provider: aiUsage.provider,
      model: aiUsage.model,
      task: aiUsage.task,
      requests: count(),
      inputTokens: total(aiUsage.inputTokens),
      outputTokens: total(aiUsage.outputTokens),
      audioSeconds: total(aiUsage.audioSeconds),
    })
    .from(aiUsage)
    .where(inRange)
    .groupBy(aiUsage.provider, aiUsage.model, aiUsage.task)
    .orderBy(aiUsage.provider, aiUsage.model, aiUsage.task);

  const byUser = await db()
    .select({
      userId: aiUsage.userId,
      name: users.name,
      email: users.email,
      meetings: sql<number>`count(distinct ${aiUsage.meetingId})`.mapWith(Number),
      tokens: total(tokens),
      audioSeconds: total(aiUsage.audioSeconds),
    })
    .from(aiUsage)
    .leftJoin(users, eq(users.id, aiUsage.userId))
    .where(inRange)
    .groupBy(aiUsage.userId, users.name, users.email)
    .orderBy(desc(total(tokens)))
    .limit(20);

  const [recorded] = await db()
    .select({ n: count() })
    .from(botSessions)
    .where(and(isNotNull(botSessions.recordingKey), days ? gte(botSessions.createdAt, new Date(Date.now() - days * DAY_MS)) : undefined));

  return { totals: totals!, byModel, byUser, recordedCalls: recorded?.n ?? 0 };
}
