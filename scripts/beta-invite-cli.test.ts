import { describe, expect, it } from "vitest";

import {
  formatCreatedInviteOutput,
  parseBetaInviteArgs,
} from "./beta-invite-cli";

describe("parseBetaInviteArgs", () => {
  it("uses sensible defaults when no flags are provided", () => {
    expect(parseBetaInviteArgs([])).toEqual({
      maxUses: 1,
      expiresInDays: 7,
      label: null,
    });
  });

  it("parses --uses, --days and --label", () => {
    expect(
      parseBetaInviteArgs([
        "--uses",
        "4",
        "--days",
        "14",
        "--label",
        "Familia 1",
      ]),
    ).toEqual({
      maxUses: 4,
      expiresInDays: 14,
      label: "Familia 1",
    });
  });

  it("rejects out-of-range values and unknown flags", () => {
    expect(() => parseBetaInviteArgs(["--uses", "0"])).toThrow(/uses/i);
    expect(() => parseBetaInviteArgs(["--uses", "101"])).toThrow(/uses/i);
    expect(() => parseBetaInviteArgs(["--days", "0"])).toThrow(/days/i);
    expect(() => parseBetaInviteArgs(["--days", "91"])).toThrow(/days/i);
    expect(() => parseBetaInviteArgs(["--bogus"])).toThrow(/unknown/i);
  });
});

describe("formatCreatedInviteOutput", () => {
  it("shows the formatted code once with max uses and expiry", () => {
    const out = formatCreatedInviteOutput({
      formattedCode: "ABCDE-FGHJK",
      maxUses: 2,
      expiresAt: new Date("2027-01-06T12:00:00.000Z"),
      label: "Familia 1",
    });
    expect(out).toContain("ABCDE-FGHJK");
    expect(out).toContain("2");
    expect(out).toContain("2027-01-06T12:00:00.000Z");
    expect(out).toContain("una sola vez");
  });
});
