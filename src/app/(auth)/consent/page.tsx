import { Shield } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { PRIVACY_POLICY_VERSION } from "@/features/auth/privacy-version";
import { getMemberByUserId, getPrimaryBaby } from "@/features/auth/queries";
import {
  hasCurrentPrivacyConsent,
  requireUserId,
} from "@/features/auth/session";
import { DeleteHouseholdDialog } from "@/features/household/components/delete-household-dialog";
import { listHouseholdMembers } from "@/features/household/queries";
import { ConsentForm } from "@/features/privacy/components/consent-form";
import { DeleteAccountDialog } from "@/features/privacy/components/delete-account-dialog";
import { ExportDataButton } from "@/features/privacy/components/export-data-button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Tu privacidad · Nidly",
};

/**
 * Explicit privacy consent gate (decision 095): shown before creating or
 * joining a household, and once on entry for existing users without hiding or
 * blocking export, account deletion or sign-out.
 */
export default function ConsentPage(): ReactNode {
  return (
    <>
      <PageHeader
        title="Tu privacidad en Nidly"
        description={`Versión ${PRIVACY_POLICY_VERSION}. Necesitamos tu consentimiento explícito para tratar datos de salud de tu bebé.`}
      />
      <Suspense fallback={<ConsentSkeleton />}>
        <ConsentSection />
      </Suspense>
    </>
  );
}

async function ConsentSection(): Promise<ReactNode> {
  const userId = await requireUserId();
  const [hasConsent, member] = await Promise.all([
    hasCurrentPrivacyConsent(userId),
    getMemberByUserId(userId),
  ]);

  if (hasConsent) {
    redirect(member ? "/" : "/join");
  }

  const [baby, members] = member
    ? await Promise.all([
        getPrimaryBaby(member.householdId),
        listHouseholdMembers(member.householdId),
      ])
    : [null, []];
  const partnerName =
    members.find((row) => row.userId !== userId)?.displayName ?? null;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          Nidly guarda las tomas, pañales, sueño, crecimiento, vacunas y
          medicamentos de tu bebé para que los veas sincronizados con tu
          familia. Son datos de salud de un menor (RGPD art. 9).
        </p>
        {member && (
          <p>
            Tus registros siguen intactos. Si prefieres no aceptar todavía,
            puedes descargar tus datos, eliminar tu cuenta o cerrar sesión aquí
            abajo.
          </p>
        )}
        <Link
          href="/privacy"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-12 w-full bg-background text-base",
          )}
        >
          <Shield aria-hidden className="size-5" />
          Leer la política de privacidad
        </Link>
      </div>

      <ConsentForm />

      <Separator />

      <section
        aria-labelledby="without-consent-title"
        className="flex flex-col gap-3"
      >
        <h2 id="without-consent-title" className="text-base font-semibold">
          Sin aceptar, también puedes
        </h2>
        {member && <ExportDataButton />}
        {member?.role === "OWNER" && partnerName && baby && (
          <DeleteHouseholdDialog
            babyName={baby.name}
            partnerName={partnerName}
          />
        )}
        <DeleteAccountDialog
          role={member?.role ?? null}
          babyName={baby?.name ?? null}
          partnerName={partnerName}
        />
        <SignOutButton />
      </section>
    </div>
  );
}

function ConsentSkeleton(): ReactNode {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-4">
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-14 w-full rounded-4xl" />
    </div>
  );
}
