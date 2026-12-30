import type { Metadata } from "next";
import type { ReactNode } from "react";

import { LoginFlow } from "@/features/auth/components/login-flow";

export const metadata: Metadata = { title: "Entrar · Nidly" };

// Signed-in visitors never reach this page: src/proxy.ts redirects them to "/".
export default function LoginPage(): ReactNode {
  return (
    <>
      <LoginFlow />
      <p className="text-center text-sm text-muted-foreground">
        Nidly ayuda a apuntar y no sustituye al consejo médico.
      </p>
    </>
  );
}
