type HeaderReader = {
  get(name: string): string | null;
};

function normalizeIp(raw: string): string | null {
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return null;
  return first.startsWith("::ffff:") ? first.slice(7) : first;
}

/**
 * Extracts the client IP from request headers (decision 098).
 *
 * Per Vercel's Request Headers documentation, `x-vercel-forwarded-for` is a
 * CDN system header populated by Vercel's edge with the client's public IP
 * (cannot be spoofed by the caller and is preserved even behind an external
 * proxy). `x-real-ip` and `x-forwarded-for` serve as fallbacks outside Vercel.
 */
export function extractClientIp(headers: HeaderReader): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = normalizeIp(candidate);
    if (normalized) return normalized;
  }
  return "unknown";
}
