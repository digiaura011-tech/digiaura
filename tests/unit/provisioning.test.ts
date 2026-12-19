import { describe, expect, it, vi } from "vitest";
import {
  promoteAdmin,
  withAdminRole,
  type ProvisioningUser,
} from "@/lib/auth/provisioning";

describe("withAdminRole / promoteAdmin (T6.1)", () => {
  it("merges role into existing app_metadata without touching other keys", () => {
    expect(withAdminRole(null)).toEqual({ role: "admin" });
    expect(withAdminRole(undefined)).toEqual({ role: "admin" });
    expect(withAdminRole({ provider: "email" })).toEqual({
      provider: "email",
      role: "admin",
    });
    // an existing non-admin role is overwritten, everything else survives
    expect(withAdminRole({ provider: "email", role: "user" })).toEqual({
      provider: "email",
      role: "admin",
    });
  });

  it("refuses emails that are not on the ADMIN_EMAILS allowlist", async () => {
    const updateUser = vi.fn();
    const result = await promoteAdmin({
      email: "stranger@example.com",
      allowlistCsv: "owner@example.com",
      findUserByEmail: vi.fn(),
      updateUser,
    });
    expect(result).toMatchObject({ ok: false, reason: "not_allowlisted" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("matches the allowlist case-insensitively and trims whitespace", async () => {
    const user: ProvisioningUser = { id: "u1", app_metadata: {} };
    const updateUser = vi.fn().mockResolvedValue(undefined);
    const result = await promoteAdmin({
      email: "  Owner@Example.COM ",
      allowlistCsv: "owner@example.com, ops@example.com",
      findUserByEmail: vi.fn().mockResolvedValue(user),
      updateUser,
    });
    expect(result).toEqual({ ok: true, changed: true });
    expect(updateUser).toHaveBeenCalledWith("u1", { role: "admin" });
  });

  it("reports a missing auth user without promoting", async () => {
    const updateUser = vi.fn();
    const result = await promoteAdmin({
      email: "owner@example.com",
      allowlistCsv: "owner@example.com",
      findUserByEmail: vi.fn().mockResolvedValue(null),
      updateUser,
    });
    expect(result).toMatchObject({ ok: false, reason: "not_found" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("is idempotent for an already-promoted admin", async () => {
    const updateUser = vi.fn();
    const result = await promoteAdmin({
      email: "owner@example.com",
      allowlistCsv: "owner@example.com",
      findUserByEmail: vi
        .fn()
        .mockResolvedValue({ id: "u1", app_metadata: { role: "admin" } }),
      updateUser,
    });
    expect(result).toEqual({ ok: true, changed: false });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("preserves unrelated app_metadata keys on promotion", async () => {
    const updateUser = vi.fn().mockResolvedValue(undefined);
    const result = await promoteAdmin({
      email: "owner@example.com",
      allowlistCsv: "owner@example.com",
      findUserByEmail: vi
        .fn()
        .mockResolvedValue({ id: "u1", app_metadata: { provider: "email" } }),
      updateUser,
    });
    expect(result).toEqual({ ok: true, changed: true });
    expect(updateUser).toHaveBeenCalledWith("u1", {
      provider: "email",
      role: "admin",
    });
  });
});
