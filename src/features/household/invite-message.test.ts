import { describe, expect, it } from "vitest";

import { buildInviteMessage } from "@/features/household/invite-message";

const CODE = "ABCDE-FGHJK";
const APP_URL = "https://nidly.example";

describe("buildInviteMessage", () => {
  it("guides the other parent through Nidly login with the code and joining the family", () => {
    const message = buildInviteMessage({ code: CODE, appUrl: APP_URL });
    expect(message).toContain("Nidly");
    expect(message).not.toContain("Métricas Bebé");
    expect(message).toContain(APP_URL);
    expect(message).toContain(CODE);
    expect(message).toContain("email");
    expect(message).toContain("Tengo un código");
  });

  it("never puts the code inside a URL, where it would reach histories and logs", () => {
    const message = buildInviteMessage({ code: CODE, appUrl: APP_URL });
    const urls = message.split(/\s+/).filter((word) => word.startsWith("http"));
    expect(urls).toEqual([APP_URL]);
  });
});
