import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/env";
import { LoginLimiter, SESSION_MS, sameText, signSession, verifyPassword, verifySession } from "@/lib/admin-credentials";

// Separate from Google sign-in: the admin panel has its own user ID and password (ADMIN_USERNAME, ADMIN_PASSWORD_HASH).
const COOKIE = "mf_admin";
const globalForLimiter = globalThis as unknown as { adminLoginLimiter?: LoginLimiter };
const limiter = (globalForLimiter.adminLoginLimiter ??= new LoginLimiter());

function credentials() {
  const { ADMIN_USERNAME: username, ADMIN_PASSWORD_HASH: passwordHash, AUTH_SECRET: secret } = env();
  return username && passwordHash ? { username, passwordHash, secret } : null;
}

export function adminLoginConfigured() {
  return credentials() !== null;
}

export async function isAdminSignedIn(): Promise<boolean> {
  const c = credentials();
  if (!c) return false;
  return verifySession((await cookies()).get(COOKIE)?.value, c.username, c.secret, c.passwordHash);
}

/** Sends anyone without a valid admin session to the admin login page. */
export async function requireAdmin() {
  if (!(await isAdminSignedIn())) redirect("/admin/login");
}

async function clientAddress() {
  const h = await headers();
  // Caddy sets X-Forwarded-For; its last entry is the address Caddy saw.
  return h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || h.get("x-real-ip") || "unknown";
}

export type LoginResult = { ok: true } | { ok: false; error: string };

export async function signInAdmin(username: string, password: string): Promise<LoginResult> {
  const c = credentials();
  if (!c) return { ok: false, error: "Admin sign-in isn't set up on this server yet." };
  const ip = await clientAddress();
  const wait = limiter.blockedFor(ip);
  if (wait > 0) return { ok: false, error: `Too many wrong attempts. Try again in ${Math.ceil(wait / 60_000)} minutes.` };

  // Always check the password, even for a wrong user ID, so timing doesn't reveal which was wrong.
  const passwordOk = verifyPassword(password, c.passwordHash);
  if (!(sameText(username.trim(), c.username) && passwordOk)) {
    limiter.fail(ip);
    console.warn(`[admin] Failed sign-in from ${ip}`);
    return { ok: false, error: "Wrong user ID or password." };
  }
  limiter.succeed(ip);
  (await cookies()).set(COOKIE, signSession(c.username, c.secret, c.passwordHash), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/admin",
    maxAge: SESSION_MS / 1000,
  });
  return { ok: true };
}

export async function signOutAdmin() {
  (await cookies()).delete({ name: COOKIE, path: "/admin" });
}
