"use client";

import { UserX } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { TextField } from "@/components/shared/text-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteAccount } from "@/features/privacy/actions";
import { DELETE_ACCOUNT_CONFIRMATION } from "@/features/privacy/schemas";
import type { HouseholdRole } from "@/generated/prisma/enums";
import { callAction } from "@/lib/call-action";
import { useOnlineStatus } from "@/lib/use-online-status";

type DeleteAccountDialogProps = {
  role: HouseholdRole | null;
  babyName: string | null;
  partnerName: string | null;
};

function describeImpact(
  role: HouseholdRole | null,
  babyName: string | null,
): string {
  if (role === "OWNER") {
    const babyText = babyName ? ` de ${babyName}` : "";
    return `Como eres la única persona en la familia, al eliminar tu cuenta también se borrarán para siempre la familia, los datos${babyText} y todos sus registros. Si quieres conservarlos, expórtalos antes. No se puede deshacer.`;
  }
  if (role === "MEMBER") {
    const babyText = babyName ? ` de ${babyName}` : "";
    return `Se borrarán para siempre tu cuenta de acceso y tu pertenencia a la familia. Los registros${babyText} seguirán disponibles para el otro progenitor, sin tu nombre. No se puede deshacer.`;
  }
  return "Se borrarán para siempre tu cuenta de acceso y tu registro de consentimiento en Nidly. No se puede deshacer.";
}

/**
 * Self-service account deletion (decision 096). When the caller is the OWNER
 * of a shared household, explains what happens to the family instead of
 * erasing it by surprise.
 */
export function DeleteAccountDialog({
  role,
  babyName,
  partnerName,
}: DeleteAccountDialogProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const isOnline = useOnlineStatus();

  if (role === "OWNER" && partnerName) {
    const babyText = babyName ? ` de ${babyName}` : "";
    return (
      <div className="rounded-2xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground">
          Antes de eliminar tu cuenta
        </p>
        <p className="mt-1">
          Eres quien creó la familia y compartes los datos{babyText} con{" "}
          {partnerName}. Para no borrar la familia por sorpresa ni dejarla sin
          responsable, primero elimina la familia (eso borrará los datos para
          los dos) o expulsa a {partnerName} en Ajustes, y después podrás
          eliminar tu cuenta.
        </p>
      </div>
    );
  }

  const isConfirmed =
    typed.trim().toUpperCase() === DELETE_ACCOUNT_CONFIRMATION;

  function changeOpen(open: boolean): void {
    setIsOpen(open);
    if (!open) {
      setTyped("");
      setError(undefined);
    }
  }

  function eraseAccount(): void {
    startTransition(async () => {
      const result = await callAction(() =>
        deleteAccount({ confirmation: typed }),
      );
      if (result.ok) return;
      const fieldError = result.error.fieldErrors?.confirmation?.[0];
      if (fieldError) setError(fieldError);
      else toast.error(result.error.message);
    });
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={changeOpen}>
      <AlertDialogTrigger
        disabled={!isOnline}
        render={
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="h-12 w-full text-base text-destructive"
          />
        }
      >
        <UserX aria-hidden className="size-5" />
        Eliminar mi cuenta
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar tu cuenta de Nidly?</AlertDialogTitle>
          <AlertDialogDescription>
            {describeImpact(role, babyName)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <TextField
          label={`Escribe «${DELETE_ACCOUNT_CONFIRMATION}» para confirmar`}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(undefined);
          }}
          error={error}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="done"
          onKeyDown={(event) => {
            if (event.key === "Enter" && isConfirmed && !isPending) {
              eraseAccount();
            }
          }}
        />
        <AlertDialogFooter>
          <AlertDialogCancel className="h-12 text-base">
            Cancelar
          </AlertDialogCancel>
          {/* Solid red, as every destructive confirmation (decision 058). */}
          <AlertDialogAction
            type="button"
            disabled={!isConfirmed || isPending}
            onClick={eraseAccount}
            className="h-12 bg-destructive text-base text-background hover:bg-destructive/90"
          >
            {isPending ? "Eliminando…" : "Eliminar mi cuenta"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
