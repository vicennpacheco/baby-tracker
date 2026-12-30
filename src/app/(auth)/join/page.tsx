import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { requireNoHousehold } from "@/features/auth/session";
import { JoinOptions } from "@/features/household/components/join-options";
import { DeleteAccountDialog } from "@/features/privacy/components/delete-account-dialog";

export const metadata: Metadata = { title: "Tu familia · Nidly" };

// Landing for signed-in users without a household (requireMember() sends
// them here). The header is static; the session check streams in.
export default function JoinPage(): ReactNode {
  return (
    <>
      <PageHeader
        title="Prepara tu familia"
        description="Elige si vas a crear una familia nueva con tu código beta o a unirte con el código de tu pareja."
      />
      <Suspense fallback={<JoinPageSkeleton />}>
        <JoinPageActions />
      </Suspense>
    </>
  );
}

async function JoinPageActions(): Promise<ReactNode> {
  await requireNoHousehold();

  return (
    <div className="mt-auto flex flex-col gap-4">
      <JoinOptions />
      <SignOutButton />
      <DeleteAccountDialog role={null} babyName={null} partnerName={null} />
    </div>
  );
}

function JoinPageSkeleton(): ReactNode {
  return (
    <div
      role="status"
      aria-label="Cargando"
      className="mt-auto flex flex-col gap-6"
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-14 w-full rounded-4xl" />
    </div>
  );
}
