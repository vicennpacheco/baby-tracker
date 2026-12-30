type HeaderReader = {
  get(name: string): string | null;
};

const MAX_CANDIDATE_LENGTH = 100;

function parseIpv4(raw: string): string | null {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    octets.push(num);
  }
  return octets.join(".");
}

function parseHexGroup(part: string): number | null {
  if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
  return Number.parseInt(part, 16);
}

/**
 * Expands a canonical or compressed IPv6 literal (with optional dotted-IPv4
 * suffix like `::ffff:203.0.113.8`) into its eight 16-bit groups.
 */
function parseIpv6Groups(raw: string): number[] | null {
  const withoutZone = raw.split("%")[0] ?? "";
  if (!withoutZone.includes(":")) return null;

  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) return null;

  const expandSide = (side: string): number[] | null => {
    if (side === "") return [];
    const tokens = side.split(":");
    const groups: number[] = [];
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index] ?? "";
      // Dotted IPv4 tail is only legal at the very end of the address.
      if (token.includes(".")) {
        if (index !== tokens.length - 1) return null;
        const ipv4 = parseIpv4(token);
        if (!ipv4) return null;
        const [a, b, c, d] = ipv4.split(".").map(Number) as [
          number,
          number,
          number,
          number,
        ];
        groups.push((a << 8) | b, (c << 8) | d);
      } else {
        const parsed = parseHexGroup(token);
        if (parsed === null) return null;
        groups.push(parsed);
      }
    }
    return groups;
  };

  if (doubleColonParts.length === 1) {
    const groups = expandSide(doubleColonParts[0] ?? "");
    return groups && groups.length === 8 ? groups : null;
  }

  const left = expandSide(doubleColonParts[0] ?? "");
  const right = expandSide(doubleColonParts[1] ?? "");
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function normalizeCandidate(raw: string): string | null {
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first || first.length > MAX_CANDIDATE_LENGTH) return null;

  // Strip optional brackets and port: "[2001:db8::1]:443" -> "2001:db8::1".
  if (first.startsWith("[")) {
    const closeIndex = first.indexOf("]");
    if (closeIndex === -1) return null;
    const inside = first.slice(1, closeIndex);
    const rest = first.slice(closeIndex + 1);
    if (rest && !/^:\d{1,5}$/.test(rest)) return null;
    return normalizeIpLiteral(inside);
  }

  // Plain IPv4 or IPv4:port ("203.0.113.9:54321").
  const ipv4PortMatch = /^(\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?$/.exec(first);
  if (ipv4PortMatch?.[1]) {
    return parseIpv4(ipv4PortMatch[1]);
  }

  return normalizeIpLiteral(first);
}

function normalizeIpLiteral(literal: string): string | null {
  const ipv4 = parseIpv4(literal);
  if (ipv4) return ipv4;

  const groups = parseIpv6Groups(literal);
  if (!groups) return null;

  // IPv4-mapped IPv6 (::ffff:0:0/96) normalizes to plain IPv4 so both forms
  // share the same rate-limit bucket.
  const isIpv4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff;
  if (isIpv4Mapped) {
    const hi = groups[6] ?? 0;
    const lo = groups[7] ?? 0;
    return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }

  // Group IPv6 clients by their /64 network prefix (first 4 groups) so
  // rotating interface identifiers within the same allocation shares a bucket.
  const prefix = groups
    .slice(0, 4)
    .map((group) => group.toString(16).padStart(4, "0"))
    .join(":");
  return `${prefix}::/64`;
}

/**
 * Extracts and normalizes the client IP from request headers (decision 098).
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
    const normalized = normalizeCandidate(candidate);
    if (normalized) return normalized;
  }
  return "unknown";
}
