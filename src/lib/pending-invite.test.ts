import { afterEach, describe, expect, it } from "vitest";

import {
  clearPendingInviteCode,
  readPendingInviteCode,
  savePendingInviteCode,
} from "@/lib/pending-invite";

type FakeStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

const originalWindow = globalThis.window;

function installWindowStorage(storage: FakeStorage | undefined): void {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: storage ? { sessionStorage: storage } : {},
  });
}

afterEach(() => {
  if (originalWindow === undefined) {
    Reflect.deleteProperty(globalThis, "window");
  } else {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    });
  }
});

describe("pending invite sessionStorage helper", () => {
  it("saves, reads and clears the pending invite code", () => {
    const store = new Map<string, string>();
    installWindowStorage({
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        store.set(k, v);
      },
      removeItem: (k) => {
        store.delete(k);
      },
    });

    expect(readPendingInviteCode()).toBe("");
    savePendingInviteCode("ABCDE-FGHJK");
    expect(readPendingInviteCode()).toBe("ABCDE-FGHJK");

    clearPendingInviteCode();
    expect(readPendingInviteCode()).toBe("");
  });

  it("clears when saving an empty or undefined code", () => {
    const store = new Map<string, string>();
    installWindowStorage({
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        store.set(k, v);
      },
      removeItem: (k) => {
        store.delete(k);
      },
    });

    savePendingInviteCode("ABCDE-FGHJK");
    savePendingInviteCode("   ");
    expect(readPendingInviteCode()).toBe("");
  });

  it("tolerates missing or throwing sessionStorage without crashing", () => {
    installWindowStorage(undefined);
    expect(() => savePendingInviteCode("ABCDE-FGHJK")).not.toThrow();
    expect(readPendingInviteCode()).toBe("");
    expect(() => clearPendingInviteCode()).not.toThrow();

    installWindowStorage({
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect(() => savePendingInviteCode("ABCDE-FGHJK")).not.toThrow();
    expect(readPendingInviteCode()).toBe("");
    expect(() => clearPendingInviteCode()).not.toThrow();
  });
});
