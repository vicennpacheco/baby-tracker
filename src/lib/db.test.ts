import { afterEach, describe, expect, it, vi } from "vitest";

const { prismaPgConstructor, prismaClientConstructor } = vi.hoisted(() => ({
  prismaPgConstructor: vi.fn(),
  prismaClientConstructor: vi.fn(),
}));

vi.mock("@prisma/adapter-pg", () => ({
  PrismaPg: class {
    constructor(config: unknown) {
      prismaPgConstructor(config);
    }
  },
}));

vi.mock("@/generated/prisma/client", () => ({
  PrismaClient: class {
    constructor(options: unknown) {
      prismaClientConstructor(options);
    }
  },
}));

vi.mock("@/lib/env", () => ({
  env: {
    DATABASE_URL:
      "postgresql://prisma:secret@127.0.0.1:6543/postgres?pgbouncer=true",
    DATABASE_CA_CERT:
      "-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----",
    NODE_ENV: "production",
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe("db pool configuration", () => {
  it("caps connections and idle timeout for serverless instances", async () => {
    await import("@/lib/db");

    expect(prismaPgConstructor).toHaveBeenCalledTimes(1);
    expect(prismaPgConstructor).toHaveBeenCalledWith({
      connectionString:
        "postgresql://prisma:secret@127.0.0.1:6543/postgres?pgbouncer=true",
      max: 3,
      idleTimeoutMillis: 10_000,
      ssl: {
        ca: "-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----",
        rejectUnauthorized: true,
      },
    });
    expect(prismaClientConstructor).toHaveBeenCalledTimes(1);
  });
});
