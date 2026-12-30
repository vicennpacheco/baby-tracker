import "server-only";

import { headers } from "next/headers";

import { extractClientIp } from "@/lib/client-ip-extract";

/** Client public IP for server-side rate limiting (decision 098). */
export async function getClientIp(): Promise<string> {
  const headerStore = await headers();
  return extractClientIp(headerStore);
}
