export type SecurityHeader = {
  key: string;
  value: string;
};

export type CspOptions = {
  supabaseUrl?: string;
  isDev: boolean;
  upgradeInsecureRequests: boolean;
};

function supabaseOrigins(rawUrl: string | undefined): string[] {
  if (!rawUrl) return [];
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return [];
    const wsProtocol = url.protocol === "https:" ? "wss:" : "ws:";
    return [url.origin, `${wsProtocol}//${url.host}`];
  } catch {
    return [];
  }
}

/**
 * Static Content-Security-Policy compatible with Cache Components
 * (`cacheComponents: true`), static `/offline`, `next-themes`, Supabase Auth
 * and Realtime, the `/monitoring` Sentry tunnel and `/sw.js` (decision 090).
 */
export function buildCspHeader({
  supabaseUrl,
  isDev,
  upgradeInsecureRequests,
}: CspOptions): string {
  const connectSources = ["'self'", ...supabaseOrigins(supabaseUrl)];
  const scriptSources = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecureRequests ? ["upgrade-insecure-requests"] : []),
  ];

  return `${directives.join("; ")};`;
}

/** Security headers applied to every route (decision 090). */
export function buildAppSecurityHeaders(options: CspOptions): SecurityHeader[] {
  return [
    {
      key: "Content-Security-Policy",
      value: buildCspHeader(options),
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      // K7 voice logging will widen `microphone=()` to `microphone=(self)`.
      value: "camera=(), microphone=(), geolocation=()",
    },
  ];
}

/**
 * Service worker headers (decision 072): never cached, so a fix reaches phones
 * on the next visit, and restricted to same-origin scripts. Applied after the
 * catch-all rule so its stricter CSP overrides the page CSP on `/sw.js`.
 */
export function buildServiceWorkerHeaders(): SecurityHeader[] {
  return [
    {
      key: "Content-Type",
      value: "application/javascript; charset=utf-8",
    },
    {
      key: "Cache-Control",
      value: "no-cache, no-store, must-revalidate",
    },
    {
      key: "Content-Security-Policy",
      value: "default-src 'self'; script-src 'self'",
    },
  ];
}
