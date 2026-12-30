"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { CodeStep } from "@/features/auth/components/code-step";
import { EmailStep } from "@/features/auth/components/email-step";

type Step = { name: "email" } | { name: "code"; email: string };

// Both steps live on /login: the email stays in client state instead of the
// URL, so it never ends up in history or server logs.
export function LoginFlow(): ReactNode {
  const [step, setStep] = useState<Step>({ name: "email" });
  const [lastEmail, setLastEmail] = useState("");

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">
          {step.name === "email" ? "Entra en Nidly" : "Escribe el código"}
        </h1>
        {step.name === "email" && (
          <p className="text-muted-foreground">
            Te enviamos un código de 8 dígitos a tu email. Si es tu primera vez
            en Nidly, necesitarás tu código de invitación.
          </p>
        )}
      </header>
      {step.name === "email" ? (
        <EmailStep
          defaultEmail={lastEmail}
          onCodeSent={(email) => {
            setLastEmail(email);
            setStep({ name: "code", email });
          }}
        />
      ) : (
        <CodeStep
          key={step.email}
          email={step.email}
          onChangeEmail={() => setStep({ name: "email" })}
        />
      )}
      <footer className="flex justify-center">
        <Link
          href="/privacy"
          className="inline-flex min-h-12 items-center px-3 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        >
          Política de privacidad de Nidly
        </Link>
      </footer>
    </>
  );
}
