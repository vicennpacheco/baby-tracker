import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/export/route";

const { getSessionUserId, getMemberByUserId, getHouseholdExport } = vi.hoisted(
  () => ({
    getSessionUserId: vi.fn(),
    getMemberByUserId: vi.fn(),
    getHouseholdExport: vi.fn(),
  }),
);

vi.mock("@/features/auth/session", () => ({ getSessionUserId }));
vi.mock("@/features/auth/queries", () => ({ getMemberByUserId }));
vi.mock("@/features/privacy/export", () => ({ getHouseholdExport }));
vi.mock("@/lib/env", () => ({ env: { APP_TIMEZONE: "Europe/Madrid" } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/export", () => {
  it("returns 401 with no-store headers when signed out", async () => {
    getSessionUserId.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(getMemberByUserId).not.toHaveBeenCalled();
  });

  it("returns 404 with no-store headers when the user has no household", async () => {
    getSessionUserId.mockResolvedValue("u1");
    getMemberByUserId.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(getHouseholdExport).not.toHaveBeenCalled();
  });

  it("streams only the caller's household as a non-cacheable JSON attachment", async () => {
    getSessionUserId.mockResolvedValue("u1");
    getMemberByUserId.mockResolvedValue({
      memberId: "m1",
      userId: "u1",
      householdId: "h1",
      role: "MEMBER",
      displayName: "Luis",
    });
    const payload = {
      schemaVersion: 1,
      exportedAt: "2026-12-30T16:00:00.000Z",
      household: {
        name: "Familia de Ana",
        createdAt: "2026-10-01T08:00:00.000Z",
        members: [],
      },
      babies: [],
      consents: [],
    };
    getHouseholdExport.mockResolvedValue(payload);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(getHouseholdExport).toHaveBeenCalledWith(
      "h1",
      "u1",
      expect.any(Date),
    );
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="nidly-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(response.headers.get("cache-control")).toBe(
      "no-store, no-cache, must-revalidate, private",
    );
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(await response.json()).toEqual(payload);
  });
});
