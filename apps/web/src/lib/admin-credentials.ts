import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// scrypt cost; N=2^15 takes ~50 ms, slow enough to make guessing a stolen hash expensive.
const N = 32_768;
const KEY_LEN = 64;
const opts = { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 };

/** "scrypt:<salt>:<hash>" in base64url. No "$", so the env file stays safe to `source` in bash. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LEN, opts);
  return `scrypt:${salt.toString("base64url")}:${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [kind, salt, hash] = stored.trim().split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length !== KEY_LEN) return false;
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, "base64url"), KEY_LEN, opts), expected);
}

/** Compares without leaking where two strings differ. */
export function sameText(a: string, b: string): boolean {
  const key = randomBytes(32);
  const digest = (s: string) => createHmac("sha256", key).update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export const SESSION_MS = 12 * 60 * 60 * 1000;

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(`admin-session:${payload}`).digest("base64url");

/**
 * A signed cookie value: "<username>.<expiry ms>.<signature>". It binds the password hash too, so
 * changing the password signs everyone out.
 */
export function signSession(username: string, secret: string, passwordHash: string, now = Date.now()): string {
  const payload = `${Buffer.from(username).toString("base64url")}.${now + SESSION_MS}`;
  return `${payload}.${mac(payload, secret + passwordHash)}`;
}

export function verifySession(value: string | undefined, username: string, secret: string, passwordHash: string, now = Date.now()): boolean {
  const parts = value?.split(".") ?? [];
  if (parts.length !== 3) return false;
  const [user, expiry, signature] = parts as [string, string, string];
  const payload = `${user}.${expiry}`;
  if (!sameText(signature, mac(payload, secret + passwordHash))) return false;
  return Buffer.from(user, "base64url").toString() === username && Number(expiry) > now;
}

/** Wrong passwords allowed per address in the window before it's locked out until the window passes. */
export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

/** Counts failed sign-ins per client address, in memory (the web app runs as one process). */
export class LoginLimiter {
  private failures = new Map<string, number[]>();

  private recent(key: string, now: number) {
    const list = (this.failures.get(key) ?? []).filter((t) => now - t < FAILURE_WINDOW_MS);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  /** Milliseconds until this address may try again; 0 when it may try now. */
  blockedFor(key: string, now = Date.now()): number {
    const list = this.recent(key, now);
    return list.length >= MAX_FAILURES ? FAILURE_WINDOW_MS - (now - list[0]!) : 0;
  }

  fail(key: string, now = Date.now()) {
    this.failures.set(key, [...this.recent(key, now), now]);
  }

  succeed(key: string) {
    this.failures.delete(key);
  }
}
