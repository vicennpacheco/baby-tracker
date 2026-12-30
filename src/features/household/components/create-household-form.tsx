"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { Controller, FormProvider, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { FormFooter } from "@/components/shared/form-footer";
import { SubmitButton } from "@/components/shared/submit-button";
import { TextField } from "@/components/shared/text-field";
import { createHousehold } from "@/features/household/actions";
import { BabyFields } from "@/features/household/components/baby-fields";
import {
  createHouseholdSchema,
  type CreateHouseholdInput,
} from "@/features/household/schemas";
import { callAction } from "@/lib/call-action";
import { applyFieldErrors } from "@/lib/forms";
import { formatInviteCode } from "@/lib/invite-code";
import {
  clearPendingInviteCode,
  readPendingInviteCode,
  savePendingInviteCode,
} from "@/lib/pending-invite";

const FIELDS = [
  "inviteCode",
  "displayName",
  "babyName",
  "babyBirthDate",
  "babySex",
] as const;
const BASE_PATH = "/join/create";
const BABY_STEP_PATH = `${BASE_PATH}?step=baby`;

type CreateHouseholdFormProps = {
  /** Today in the household time zone ("2026-10-08"), computed on the server. */
  maxBirthDate: string;
};

/**
 * Creating the family in two steps, you (with the beta code) then the baby,
 * sent once at the end (decisions 071 and 097): the beta invite is consumed
 * atomically in the same transaction that creates the family, its OWNER and
 * the baby.
 */
export function CreateHouseholdForm({
  maxBirthDate,
}: CreateHouseholdFormProps): ReactNode {
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  // Generated once per form: a retry or a double tap sends the same ids, so
  // createHousehold stays idempotent (CLAUDE.md §2.3).
  const [ids] = useState(() => ({
    householdId: crypto.randomUUID(),
    babyId: crypto.randomUUID(),
  }));
  const form = useForm({
    resolver: zodResolver(createHouseholdSchema),
    defaultValues: {
      ...ids,
      inviteCode: "",
      displayName: "",
      babyName: "",
      babyBirthDate: "",
    },
  });
  const inviteCode = useWatch({ control: form.control, name: "inviteCode" });
  const displayName = useWatch({ control: form.control, name: "displayName" });
  const wantsBabyStep = searchParams.get("step") === "baby";
  // Step 2 only after step 1: a reload or a shared link to it starts over.
  const step =
    wantsBabyStep && inviteCode.trim() && displayName.trim() ? "baby" : "you";
  const shownStep = useRef(step);

  useEffect(() => {
    // Prefill after mount to avoid hydration mismatch if sessionStorage holds
    // the code typed on /login.
    const pending = readPendingInviteCode();
    if (pending && !form.getValues("inviteCode")) {
      form.setValue("inviteCode", pending);
    }
  }, [form]);

  useEffect(() => {
    if (wantsBabyStep && step === "you") {
      window.history.replaceState(null, "", BASE_PATH);
    }
  }, [wantsBabyStep, step]);

  useEffect(() => {
    // Keyboard and screen reader users land on the new step's first field;
    // the first load leaves focus where the browser puts it.
    if (shownStep.current === step) return;
    shownStep.current = step;
    if (step === "baby") {
      form.setFocus("babyName");
    } else {
      form.setFocus(
        form.getFieldState("inviteCode").invalid ? "inviteCode" : "displayName",
      );
    }
  }, [step, form]);

  function onSubmit(values: CreateHouseholdInput): void {
    startTransition(async () => {
      // On success the action redirects home (callAction rethrows it). Clear
      // storage before redirecting; restore it on non-code failures so a retry
      // after reload still remembers the code.
      clearPendingInviteCode();
      const result = await callAction(() => createHousehold(values));
      if (result.ok) return;
      const { message, fieldErrors } = result.error;
      if (!fieldErrors?.inviteCode) {
        savePendingInviteCode(formatInviteCode(values.inviteCode));
      }
      if (!applyFieldErrors(form.setError, FIELDS, fieldErrors)) {
        toast.error(message);
      }
      // Step 1's fields are not on screen: go back to show their errors.
      if (fieldErrors?.inviteCode || fieldErrors?.displayName) {
        window.history.back();
      }
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    if (step === "baby") {
      void form.handleSubmit(onSubmit)(event);
      return;
    }
    event.preventDefault();
    void form.trigger(["inviteCode", "displayName"]).then((isValid) => {
      if (isValid) window.history.pushState(null, "", BABY_STEP_PATH);
    });
  }

  return (
    <FormProvider {...form}>
      <p role="status" className="sr-only">
        {step === "you" ? "Paso 1 de 2: tú." : "Paso 2 de 2: tu bebé."}
      </p>
      {step === "you" ? (
        <PageHeader
          backHref="/join"
          title="Crea tu familia"
          description="Paso 1 de 2. Necesitas tu código beta. Después podrás invitar al otro progenitor."
        />
      ) : (
        <PageHeader
          onBack={() => window.history.back()}
          title="Tu bebé"
          description="Paso 2 de 2."
        />
      )}
      <form
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col gap-6"
        noValidate
      >
        {step === "you" ? (
          <>
            <Controller
              name="inviteCode"
              control={form.control}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  label="Código de invitación beta"
                  description="10 letras y números, como ABCDE-FGHJK. Solo sirve para crear una familia nueva."
                  error={fieldState.error?.message}
                  placeholder="ABCDE-FGHJK"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  maxLength={20}
                  className="font-mono text-xl tracking-widest uppercase"
                />
              )}
            />
            <Controller
              name="displayName"
              control={form.control}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  label="Tu nombre"
                  description="Así sabrá el otro progenitor quién registró cada cosa."
                  error={fieldState.error?.message}
                  autoComplete="given-name"
                  autoCapitalize="words"
                  enterKeyHint="next"
                />
              )}
            />
          </>
        ) : (
          <BabyFields maxBirthDate={maxBirthDate} />
        )}
        <FormFooter>
          <SubmitButton isPending={isPending} pendingLabel="Creando…">
            {step === "you" ? "Continuar" : "Crear familia"}
          </SubmitButton>
        </FormFooter>
      </form>
    </FormProvider>
  );
}
