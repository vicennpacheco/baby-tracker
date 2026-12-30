import { describe, expect, it } from "vitest";

import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import {
  assertLegalContentReadyForProduction,
  DELETE_ACCOUNT_SECTIONS,
  findPendingMarkers,
  PRIVACY_POLICY_SECTIONS,
  type LegalSection,
} from "@/features/privacy/policy";

function flattenSections(sections: readonly LegalSection[]): string {
  return sections
    .flatMap((section) => [
      section.title,
      ...section.paragraphs,
      ...(section.items ?? []),
    ])
    .join("\n");
}

describe("privacy policy content", () => {
  it("defines a non-empty policy version", () => {
    expect(PRIVACY_POLICY_VERSION.trim().length).toBeGreaterThan(0);
  });

  it("never embeds an email address in the repository", () => {
    const allText = flattenSections([
      ...PRIVACY_POLICY_SECTIONS,
      ...DELETE_ACCOUNT_SECTIONS,
    ]);
    expect(allText).not.toMatch(/\S+@\S+/);
  });

  it("covers minor health data, processors, retention, rights, export, deletion, beta codes and rate limits", () => {
    const text = flattenSections(PRIVACY_POLICY_SECTIONS);
    expect(text).toContain("datos de salud de un menor");
    expect(text).toContain("Supabase");
    expect(text).toContain("Vercel");
    expect(text).toContain("Sentry");
    expect(text).toContain("exportar");
    expect(text).toContain("eliminar");
    expect(text).toContain("beta");
    expect(text).toContain("15 minutos");
    expect(text).toContain("HMAC");
  });
});

describe("findPendingMarkers", () => {
  it("finds every [PENDIENTE] marker across titles, paragraphs and list items", () => {
    const sample: LegalSection[] = [
      {
        id: "one",
        title: "Responsable",
        paragraphs: ["Titular: [PENDIENTE: nombre del responsable]."],
        items: ["Plazo: [PENDIENTE: retención de copias].", "Sin marca."],
      },
    ];
    expect(findPendingMarkers(sample)).toEqual([
      "[PENDIENTE: nombre del responsable]",
      "[PENDIENTE: retención de copias]",
    ]);
  });

  it("returns an empty array when no markers remain", () => {
    const clean: LegalSection[] = [
      {
        id: "clean",
        title: "Responsable",
        paragraphs: ["Texto definitivo."],
      },
    ];
    expect(findPendingMarkers(clean)).toEqual([]);
  });
});

describe("assertLegalContentReadyForProduction", () => {
  const cleanSections: LegalSection[] = [
    { id: "ok", title: "Aviso", paragraphs: ["Todo decidido."] },
  ];
  const pendingSections: LegalSection[] = [
    {
      id: "pending",
      title: "Responsable",
      paragraphs: ["[PENDIENTE: titular]."],
    },
  ];

  it("blocks production builds while [PENDIENTE] markers remain", () => {
    expect(() =>
      assertLegalContentReadyForProduction(
        "production",
        "privacy@example.com",
        pendingSections,
      ),
    ).toThrow(/PENDIENTE/);
  });

  it("blocks production builds when PRIVACY_CONTACT_EMAIL is missing", () => {
    expect(() =>
      assertLegalContentReadyForProduction(
        "production",
        undefined,
        cleanSections,
      ),
    ).toThrow(/PRIVACY_CONTACT_EMAIL/);
  });

  it("allows production builds once markers are resolved and contact email is set", () => {
    expect(() =>
      assertLegalContentReadyForProduction(
        "production",
        "privacy@example.com",
        cleanSections,
      ),
    ).not.toThrow();
  });

  it("allows preview and local builds while owner decisions are pending", () => {
    expect(() =>
      assertLegalContentReadyForProduction(
        "preview",
        undefined,
        pendingSections,
      ),
    ).not.toThrow();
    expect(() =>
      assertLegalContentReadyForProduction(
        undefined,
        undefined,
        pendingSections,
      ),
    ).not.toThrow();
  });

  it("blocks production today until the owner replaces every [PENDIENTE] marker", () => {
    expect(() =>
      assertLegalContentReadyForProduction("production", "privacy@example.com"),
    ).toThrow(/PENDIENTE/);
  });

  it.runIf(process.env.VERCEL_ENV === "production")(
    "has zero [PENDIENTE] markers and a contact email when launching to production",
    () => {
      expect(
        findPendingMarkers([
          ...PRIVACY_POLICY_SECTIONS,
          ...DELETE_ACCOUNT_SECTIONS,
        ]),
      ).toEqual([]);
      expect(process.env.PRIVACY_CONTACT_EMAIL).toBeTruthy();
    },
  );
});
