import "server-only";
import { users } from "@minuteflow/db";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { env } from "@/env";
import { db } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin-emails";
import { requireUserId } from "@/lib/session";

/** Whether this signed-in user's email is in ADMIN_EMAILS. Reads the email from the database, not the session. */
export async function isAdmin(userId: string): Promise<boolean> {
  const [user] = await db().select({ email: users.email }).from(users).where(eq(users.id, userId));
  return isAdminEmail(user?.email, env().ADMIN_EMAILS);
}

/** Lets admins through; everyone else gets a plain 404, so the page's existence isn't revealed. */
export async function requireAdmin(): Promise<string> {
  const userId = await requireUserId();
  if (!(await isAdmin(userId))) notFound();
  return userId;
}
