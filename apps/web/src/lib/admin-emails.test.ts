import { describe, expect, it } from "vitest";
import { isAdminEmail } from "./admin-emails";

describe("admin emails", () => {
  it("matches listed emails regardless of case and spacing", () => {
    expect(isAdminEmail("Owner@Example.com", " someone@x.io, owner@example.com ")).toBe(true);
    expect(isAdminEmail("other@example.com", "owner@example.com")).toBe(false);
  });

  it("lets nobody in when the list or the email is empty", () => {
    expect(isAdminEmail("owner@example.com", "")).toBe(false);
    expect(isAdminEmail(null, "owner@example.com")).toBe(false);
    expect(isAdminEmail("", ",,")).toBe(false);
  });
});
