import { NextResponse } from "next/server";

import { getMemberByUserId } from "@/features/auth/queries";
import { getSessionUserId } from "@/features/auth/session";
import { getHouseholdExport } from "@/features/privacy/export";
import { formatDateInputValue } from "@/lib/dates";
import { env } from "@/lib/env";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie",
};

/**
 * Portable JSON export of the caller's household (CLAUDE.md §2.2, decision 096).
 * Deliberately works even before accepting the current privacy policy so
 * existing users can export their data before deciding (decision 095).
 */
export async function GET(): Promise<NextResponse> {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "No has iniciado sesión." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const member = await getMemberByUserId(userId);
  if (!member) {
    return NextResponse.json(
      { error: "No perteneces a ninguna familia." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const now = new Date();
  const payload = await getHouseholdExport(member.householdId, userId, now);
  if (!payload) {
    return NextResponse.json(
      { error: "No hemos encontrado los datos de tu familia." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const dayStamp = formatDateInputValue(now, env.APP_TIMEZONE);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="nidly-export-${dayStamp}.json"`,
    },
  });
}
