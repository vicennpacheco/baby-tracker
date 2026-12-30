import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";

describe("manifest", () => {
  it("uses Nidly as the visible name while preserving the installed PWA identity", () => {
    const result = manifest();
    expect(result.name).toBe("Nidly");
    expect(result.short_name).toBe("Nidly");
    expect(result.id).toBe("/");
    expect(result.start_url).toBe("/");
    expect(result.scope).toBe("/");
  });
});
