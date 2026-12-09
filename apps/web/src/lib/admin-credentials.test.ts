import { describe, expect, it } from "vitest";
import { FAILURE_WINDOW_MS, hashPassword, LoginLimiter, MAX_FAILURES, SESSION_MS, signSession, verifyPassword, verifySession } from "./admin-credentials";

describe("admin password", () => {
  it("checks a password against its hash, with a fresh salt each time", () => {
    const hash = hashPassword("correct horse");
    expect(hash).toMatch(/^scrypt:[\w-]+:[\w-]+$/);
    expect(hash).not.toContain("$");
    expect(verifyPassword("correct horse", hash)).toBe(true);
    expect(verifyPassword("correct horsE", hash)).toBe(false);
    expect(hashPassword("correct horse")).not.toBe(hash);
  });

  it("rejects malformed hashes", () => {
    expect(verifyPassword("x", "")).toBe(false);
    expect(verifyPassword("x", "plain-text-password")).toBe(false);
    expect(verifyPassword("x", "scrypt:abc:def")).toBe(false);
  });
});

describe("admin session", () => {
  const now = 1_800_000_000_000;
  const cookie = signSession("admin", "secret", "hash1", now);

  it("accepts its own cookie until it expires", () => {
    expect(verifySession(cookie, "admin", "secret", "hash1", now + 1000)).toBe(true);
    expect(verifySession(cookie, "admin", "secret", "hash1", now + SESSION_MS + 1)).toBe(false);
  });

  it("rejects tampered cookies, another secret, a renamed admin or a changed password", () => {
    const [user, expiry, sig] = cookie.split(".");
    expect(verifySession(`${user}.${Number(expiry) + 999_999}.${sig}`, "admin", "secret", "hash1", now)).toBe(false);
    expect(verifySession(cookie, "admin", "other", "hash1", now)).toBe(false);
    expect(verifySession(cookie, "root", "secret", "hash1", now)).toBe(false);
    expect(verifySession(cookie, "admin", "secret", "hash2", now)).toBe(false);
    expect(verifySession(undefined, "admin", "secret", "hash1", now)).toBe(false);
    expect(verifySession("garbage", "admin", "secret", "hash1", now)).toBe(false);
  });
});

describe("login limiter", () => {
  it("locks an address out after repeated failures until the window passes", () => {
    const limiter = new LoginLimiter();
    const t = 1_000_000;
    for (let i = 0; i < MAX_FAILURES - 1; i++) limiter.fail("1.2.3.4", t + i);
    expect(limiter.blockedFor("1.2.3.4", t + 10)).toBe(0);
    limiter.fail("1.2.3.4", t + 10);
    expect(limiter.blockedFor("1.2.3.4", t + 20)).toBeGreaterThan(0);
    expect(limiter.blockedFor("5.6.7.8", t + 20)).toBe(0);
    expect(limiter.blockedFor("1.2.3.4", t + FAILURE_WINDOW_MS + 20)).toBe(0);
  });

  it("forgets failures after a successful sign-in", () => {
    const limiter = new LoginLimiter();
    for (let i = 0; i < MAX_FAILURES - 1; i++) limiter.fail("ip", i);
    limiter.succeed("ip");
    limiter.fail("ip", 10);
    expect(limiter.blockedFor("ip", 11)).toBe(0);
  });
});
