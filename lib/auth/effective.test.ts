import { describe, expect, test } from "vitest";
import { effectiveAccess } from "@/lib/auth/effective";
import { ADMIN_READ_PERMISSION, type PermissionsConfig } from "@/types/permissions";
import type { PublicUser } from "@/lib/auth/users";

const config: PermissionsConfig = {
  permissions: [{ id: "media", label: "Media" }],
  roles: [
    { id: "viewer", label: "Viewer", permissions: ["media"] },
    { id: "pages", label: "Page reader", permissions: [], capabilities: ["pages:read"] },
  ],
};

function user(over: Partial<PublicUser>): PublicUser {
  return { username: "u", role: "user", disabled: false, roles: [], permissions: [], ...over } as PublicUser;
}

describe("effectiveAccess seesAll", () => {
  test("a plain role holder only sees their tags", () => {
    const [r] = effectiveAccess([user({ roles: ["viewer"] })], config);
    expect(r.seesAll).toBe(false);
    expect(r.permissions.media).toBe("Viewer");
  });

  test("pages:read means every page is visible", () => {
    const [r] = effectiveAccess([user({ roles: ["pages"] })], config);
    expect(r.seesAll).toBe(true);
  });

  test("the built-in admin-read tag means every page is visible", () => {
    const [r] = effectiveAccess([user({ permissions: [ADMIN_READ_PERMISSION] })], config);
    expect(r.seesAll).toBe(true);
  });

  test("admins see everything", () => {
    const [r] = effectiveAccess([user({ role: "admin" })], config);
    expect(r.seesAll).toBe(true);
  });
});
