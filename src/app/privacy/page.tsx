import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { BackButton } from "@/features/privacy/components/back-button";
import { LegalSections } from "@/features/privacy/components/legal-sections";
import {
  assertLegalContentReadyForProduction,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
} from "@/features/privacy/policy";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Política de privacidad · Nidly",
  description:
    "Qué datos guarda Nidly, quién los trata y cómo puedes exportarlos o borrarlos.",
};

// Public static page (excluded from src/proxy.ts, decision 095). Runs the
// production readiness check at build time so unresolved [PENDIENTE] markers
// or a missing contact email stop a production deploy.
export default function PrivacyPage(): ReactNode {
  assertLegalContentReadyForProduction(
    env.VERCEL_ENV,
    env.PRIVACY_CONTACT_EMAIL,
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pt-[calc(env(safe-area-inset-top)_+_2rem)] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="flex flex-col gap-2">
        <BackButton fallbackHref="/" />
        <h1 className="text-3xl font-semibold text-balance">
          Política de privacidad de Nidly
        </h1>
        <p className="text-sm text-muted-foreground">
          Versión {PRIVACY_POLICY_VERSION}
        </p>
      </header>

      <LegalSections
        sections={PRIVACY_POLICY_SECTIONS}
        contactEmail={env.PRIVACY_CONTACT_EMAIL}
      />

      <footer className="flex flex-col gap-3 border-t border-border pt-6">
        <Link
          href="/delete-account"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-12 w-full text-base",
          )}
        >
          Instrucciones para eliminar tu cuenta
        </Link>
        <Link
          href="/login"
          className={cn(
            buttonVariants({ variant: "ghost", size: "lg" }),
            "h-12 w-full text-base",
          )}
        >
          Ir a entrar en Nidly
        </Link>
      </footer>
    </main>
  );
}
