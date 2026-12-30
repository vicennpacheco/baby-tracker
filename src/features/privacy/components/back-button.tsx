"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type BackButtonProps = {
  fallbackHref: string;
};

/**
 * Public legal pages can be opened from inside the app (/login, /settings,
 * /consent) or straight from an external link (e.g. Google Play). Goes back
 * in history when coming from this origin, otherwise navigates to fallbackHref.
 */
export function BackButton({ fallbackHref }: BackButtonProps): ReactNode {
  const router = useRouter();

  function handleBack(): void {
    const hasSameOriginReferrer =
      typeof document !== "undefined" &&
      document.referrer.startsWith(window.location.origin);
    if (hasSameOriginReferrer && window.history.length > 1) {
      window.history.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Atrás"
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon" }),
        "-ml-3 size-12",
      )}
    >
      <ChevronLeft aria-hidden className="size-6" />
    </button>
  );
}
