import { describe, expect, it } from "vitest";

import {
  acceptPrivacyConsentSchema,
  DELETE_ACCOUNT_CONFIRMATION,
  deleteAccountSchema,
} from "@/features/privacy/schemas";

describe("acceptPrivacyConsentSchema", () => {
  it("accepts explicit boolean true", () => {
    expect(acceptPrivacyConsentSchema.safeParse({ accepted: true })).toEqual({
      success: true,
      data: { accepted: true },
    });
  });

  it("rejects false, missing value and truthy strings", () => {
    expect(
      acceptPrivacyConsentSchema.safeParse({ accepted: false }).success,
    ).toBe(false);
    expect(acceptPrivacyConsentSchema.safeParse({}).success).toBe(false);
    expect(
      acceptPrivacyConsentSchema.safeParse({ accepted: "true" }).success,
    ).toBe(false);
  });
});

describe("deleteAccountSchema", () => {
  it("accepts ELIMINAR regardless of case or surrounding whitespace", () => {
    expect(
      deleteAccountSchema.safeParse({ confirmation: " eliminar " }).success,
    ).toBe(true);
    expect(
      deleteAccountSchema.safeParse({
        confirmation: DELETE_ACCOUNT_CONFIRMATION,
      }).success,
    ).toBe(true);
  });

  it("rejects empty or different text", () => {
    expect(deleteAccountSchema.safeParse({ confirmation: "" }).success).toBe(
      false,
    );
    expect(
      deleteAccountSchema.safeParse({ confirmation: "borrar" }).success,
    ).toBe(false);
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
  });
});
