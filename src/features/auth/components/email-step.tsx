"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTransition, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { requestEmailOtp } from "@/features/auth/actions";
import {
  requestEmailOtpSchema,
  type RequestEmailOtpInput,
} from "@/features/auth/schemas";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { callAction } from "@/lib/call-action";
import { applyFieldErrors } from "@/lib/forms";
import { formatInviteCode } from "@/lib/invite-code";
import {
  clearPendingInviteCode,
  savePendingInviteCode,
} from "@/lib/pending-invite";

const FIELDS = ["email", "inviteCode"] as const;

type EmailStepProps = {
  defaultEmail: string;
  onCodeSent: (email: string) => void;
};

export function EmailStep({
  defaultEmail,
  onCodeSent,
}: EmailStepProps): ReactNode {
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(requestEmailOtpSchema),
    defaultValues: { email: defaultEmail, inviteCode: "" },
  });

  function onSubmit(values: RequestEmailOtpInput): void {
    startTransition(async () => {
      const result = await callAction(() => requestEmailOtp(values));
      const rememberCode = (): void => {
        if (values.inviteCode) {
          savePendingInviteCode(formatInviteCode(values.inviteCode));
        } else {
          clearPendingInviteCode();
        }
      };
      if (result.ok) {
        rememberCode();
        onCodeSent(values.email);
        return;
      }
      const { code, message, fieldErrors } = result.error;
      // Rate limited means a code was sent moments ago: let them type it.
      if (code === "CONFLICT") {
        rememberCode();
        toast.info(message);
        onCodeSent(values.email);
        return;
      }
      if (!applyFieldErrors(form.setError, FIELDS, fieldErrors)) {
        toast.error(message);
      }
    });
  }

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-1 flex-col gap-6"
      noValidate
    >
      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <Input
              {...field}
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="tu@email.com"
              aria-invalid={fieldState.invalid}
              className="h-12 text-base"
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <Controller
        name="inviteCode"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="login-invite-code">
              Código de invitación (solo si es tu primera vez)
            </FieldLabel>
            <FieldDescription>
              Si ya tienes cuenta, déjalo vacío. Si es tu primera vez, escribe
              tu código beta (para crear una familia) o el código que te envió
              tu pareja (para unirte).
            </FieldDescription>
            <Input
              {...field}
              value={field.value ?? ""}
              id="login-invite-code"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={20}
              placeholder="ABCDE-FGHJK"
              aria-invalid={fieldState.invalid}
              className="h-12 font-mono text-base tracking-widest uppercase"
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <Button
        type="submit"
        size="lg"
        disabled={isPending}
        className="mt-auto h-14 w-full text-base"
      >
        {isPending ? "Enviando…" : "Enviarme el código"}
      </Button>
    </form>
  );
}
