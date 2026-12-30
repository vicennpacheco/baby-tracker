import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { BackButton } from "@/features/privacy/components/back-button";
import { LegalSections } from "@/features/privacy/components/legal-sections";
import {
  assertLegalContentReadyForProduction,
  DELETE_ACCOUNT_SECTIONS,
} from "@/features/privacy/policy";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Eliminar tu cuenta · Nidly",
  description:
    "Instrucciones para eliminar tu cuenta y los datos asociados en Nidly, incluso si ya no tienes la app.",
};

// Public static page required by Google Play (excluded from src/proxy.ts,
// decision 096). Checked by assertLegalContentReadyForProduction at build time.
export default function DeleteAccountPage(): ReactNode {
  assertLegalContentReadyForProduction(
    env.VERCEL_ENV,
    env.PRIVACY_CONTACT_EMAIL,
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pt-[calc(env(safe-area-inset-top)_+_2rem)] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="flex flex-col gap-2">
        <BackButton fallbackHref="/privacy" />
        <h1 className="text-3xl font-semibold text-balance">
          Eliminar tu cuenta de Nidly
        </h1>
        <p className="text-muted-foreground">
          Cómo borrar tu cuenta y tus datos aunque ya no tengas la app
          instalada.
        </p>
      </header>

      <LegalSections
        sections={DELETE_ACCOUNT_SECTIONS}
        contactEmail={env.PRIVACY_CONTACT_EMAIL}
      />

      <footer className="flex flex-col gap-3 border-t border-border pt-6">
        <Link
          href="/login"
          className={cn(
            buttonVariants({ size: "lg" }),
            "h-14 w-full text-base",
          )}
        >
          Entrar en Nidly para eliminar mi cuenta
        </Link>
        <Link
          href="/privacy"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-12 w-full text-base",
          )}
        >
          Ver la política de privacidad
        </Link>
      </footer>
    </main>
  );
}
