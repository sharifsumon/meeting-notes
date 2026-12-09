import { meetings } from "@minuteflow/db";
import { sql } from "drizzle-orm";

/**
 * recordEnabled for an event synced before. It is the user's choice, so it is kept, except when the
 * event only now becomes an upcoming Meet call: it was saved before Google attached the Meet link (or
 * the link was added later), or it was cancelled or over and has been restored or moved ahead. Its
 * "off" came from the calendar, not from the user (the Record switch isn't offered without a Meet
 * link), so it gets the value a new event would.
 */
export function recordEnabledOnResync(recordable: boolean, now: Date) {
  return sql`case when ${recordable}::boolean and (
      ${meetings.platform} is distinct from 'google_meet'
      or ${meetings.cancelled}
      or ${meetings.endsAt} <= ${now.toISOString()}::timestamptz
    ) then true else ${meetings.recordEnabled} end`;
}
