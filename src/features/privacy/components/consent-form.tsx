"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { SubmitButton } from "@/components/shared/submit-button";
import { Field, FieldError } from "@/components/ui/field";
import { acceptPrivacyConsent } from "@/features/privacy/actions";
import { callAction } from "@/lib/call-action";

/**
 * Explicit consent checkbox (unchecked by default, decision 095). Validated
 * both here and in the Server Action with Zod.
 */
export function ConsentForm(): ReactNode {
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!accepted) {
      setError("Marca la casilla para confirmar tu consentimiento.");
      return;
    }

    startTransition(async () => {
      const result = await callAction(() =>
        acceptPrivacyConsent({ accepted: true }),
      );
      if (result.ok) return;
      const fieldError = result.error.fieldErrors?.accepted?.[0];
      if (fieldError) setError(fieldError);
      else toast.error(result.error.message);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Field data-invalid={Boolean(error)}>
        <label
          htmlFor="privacy-consent-checkbox"
          className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border border-input bg-background p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
        >
          <input
            id="privacy-consent-checkbox"
            type="checkbox"
            checked={accepted}
            onChange={(event) => {
              setAccepted(event.target.checked);
              if (event.target.checked) setError(undefined);
            }}
            aria-invalid={Boolean(error)}
            className="mt-0.5 size-6 shrink-0 accent-primary"
          />
          <span className="text-base leading-snug">
            He leído la política de privacidad de Nidly y doy mi consentimiento
            explícito para guardar y sincronizar los datos de salud de mi bebé.
          </span>
        </label>
        {error && <FieldError errors={[{ message: error }]} />}
      </Field>

      <SubmitButton isPending={isPending} pendingLabel="Guardando…">
        Aceptar y continuar
      </SubmitButton>
    </form>
  );
}
