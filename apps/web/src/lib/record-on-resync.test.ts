import { calendars, createDb, meetings, users } from "@minuteflow/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@/lib/google/normalize";
import { recordEnabledOnResync } from "@/lib/record-on-resync";

// Needs a migrated Postgres database: TEST_DATABASE_URL=postgres://... pnpm test
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("recordEnabled when an event syncs again", () => {
  const db = url ? createDb(url) : (null as never);
  const now = new Date();
  const hour = 60 * 60_000;
  let userId = "";
  let calendarId = "";

  beforeAll(async () => {
    const [user] = await db.insert(users).values({ email: `resync-${crypto.randomUUID()}@test` }).returning({ id: users.id });
    userId = user!.id;
    const [calendar] = await db
      .insert(calendars)
      .values({ userId, provider: "google", externalId: "primary", name: "Test", enabled: true })
      .returning({ id: calendars.id });
    calendarId = calendar!.id;
  });
  afterAll(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  /** The same upsert syncMeetings runs, for a user who records automatically. */
  async function sync(e: NormalizedEvent) {
    const recordable = e.platform === "google_meet" && !e.cancelled && e.endsAt.getTime() > now.getTime();
    const [row] = await db
      .insert(meetings)
      .values({ userId, calendarId, ...e, recordEnabled: recordable })
      .onConflictDoUpdate({
        target: [meetings.calendarId, meetings.externalEventId],
        set: {
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          meetingUrl: e.meetingUrl,
          platform: e.platform,
          cancelled: e.cancelled,
          recordEnabled: recordEnabledOnResync(recordable, now),
        },
      })
      .returning({ id: meetings.id, recordEnabled: meetings.recordEnabled });
    if (!row) throw new Error("upsert returned no row");
    return row;
  }

  const event = (over: Partial<NormalizedEvent> = {}): NormalizedEvent => ({
    externalEventId: crypto.randomUUID(),
    title: "Call",
    startsAt: new Date(now.getTime() + hour),
    endsAt: new Date(now.getTime() + 2 * hour),
    meetingUrl: "https://meet.google.com/abc-defg-hij",
    platform: "google_meet",
    cancelled: false,
    ...over,
  });

  it("turns recording on when the Meet link arrives after the first sync", async () => {
    const e = event({ meetingUrl: null, platform: null });
    expect((await sync(e)).recordEnabled).toBe(false);
    const meet = { ...e, meetingUrl: "https://meet.google.com/abc-defg-hij", platform: "google_meet" as const };
    expect((await sync(meet)).recordEnabled).toBe(true);
  });

  it("keeps the user's choice to not record a Meet call", async () => {
    const e = event();
    const { id } = await sync(e);
    await db.update(meetings).set({ recordEnabled: false }).where(eq(meetings.id, id));
    expect((await sync({ ...e, title: "Renamed" })).recordEnabled).toBe(false);
  });

  it("turns recording on when a cancelled call is restored", async () => {
    const e = event({ cancelled: true });
    expect((await sync(e)).recordEnabled).toBe(false);
    expect((await sync({ ...e, cancelled: false })).recordEnabled).toBe(true);
  });

  it("turns recording on when a call that was over is moved ahead", async () => {
    const e = event({ startsAt: new Date(now.getTime() - 2 * hour), endsAt: new Date(now.getTime() - hour / 2) });
    expect((await sync(e)).recordEnabled).toBe(false);
    expect((await sync(event({ externalEventId: e.externalEventId }))).recordEnabled).toBe(true);
  });

  it("doesn't turn recording on for a call that isn't on Meet", async () => {
    const e = event({ meetingUrl: null, platform: null });
    await sync(e);
    const teams = { ...e, meetingUrl: "https://teams.microsoft.com/meet/1", platform: "microsoft_teams" as const };
    expect((await sync(teams)).recordEnabled).toBe(false);
  });
});
