import { z } from "zod";

export const acceptPrivacyConsentSchema = z.object({
  accepted: z.literal(true, {
    error: "Marca la casilla para confirmar tu consentimiento.",
  }),
});

export type AcceptPrivacyConsentInput = z.infer<
  typeof acceptPrivacyConsentSchema
>;

export const DELETE_ACCOUNT_CONFIRMATION = "ELIMINAR";

export const deleteAccountSchema = z.object({
  confirmation: z
    .string({
      error: `Escribe ${DELETE_ACCOUNT_CONFIRMATION} para confirmar.`,
    })
    .trim()
    .refine((value) => value.toUpperCase() === DELETE_ACCOUNT_CONFIRMATION, {
      error: `Escribe ${DELETE_ACCOUNT_CONFIRMATION} para confirmar.`,
    }),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
