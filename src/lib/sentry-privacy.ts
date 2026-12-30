import type {
  Breadcrumb,
  ErrorEvent,
  EventHint,
  Exception,
} from "@sentry/nextjs";

/**
 * Privacy rules for error monitoring (decisions 086 and 091): telemetry stays
 * in Sentry's EU region and carries no personal or health data. Pure functions,
 * shared by the client, server and edge SDKs.
 */

const EU_INGEST_HOST = /^o\d+\.ingest\.de\.sentry\.io$/;
const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SAFE_CODE_PATTERN = /^[A-Z0-9_]{2,16}$/;

/** Only DSNs of Sentry's EU data region; anything else must not start the SDK. */
export function isEuSentryDsn(dsn: string): boolean {
  try {
    const url = new URL(dsn);
    return (
      url.protocol === "https:" &&
      url.username !== "" &&
      EU_INGEST_HOST.test(url.hostname) &&
      /^\/\d+$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

// Query strings carry days, tokens and ids; fragments, UI state.
function stripQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

function maskUuids(value: string): string {
  return value.replaceAll(UUID_PATTERN, "[id]");
}

function scrubUrl(url: string): string {
  return maskUuids(stripQuery(url));
}

function readSafeErrorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    SAFE_CODE_PATTERN.test(error.code)
  ) {
    return error.code;
  }
  return undefined;
}

function readSanitizedValueCode(
  type: string,
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  const prefix = `${type} (`;
  if (!value.startsWith(prefix) || !value.endsWith(")")) return undefined;
  const code = value.slice(prefix.length, -1);
  return SAFE_CODE_PATTERN.test(code) ? code : undefined;
}

// Typed input could be a note about the baby's health; console output could
// print form values.
const DROPPED_BREADCRUMBS = new Set(["ui.input", "console"]);
const URL_FIELDS = new Set(["url", "from", "to"]);
const DROPPED_BREADCRUMB_DATA_KEYS = new Set([
  "body",
  "data",
  "arguments",
  "args",
  "params",
  "query",
  "headers",
  "cookies",
]);

function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const next: Breadcrumb = { ...breadcrumb };
  if (typeof next.message === "string") {
    next.message = maskUuids(stripQuery(next.message));
  }
  if (breadcrumb.data) {
    const entries: [string, unknown][] = [];
    for (const [key, value] of Object.entries(breadcrumb.data)) {
      if (DROPPED_BREADCRUMB_DATA_KEYS.has(key)) continue;
      if (URL_FIELDS.has(key) && typeof value === "string") {
        entries.push([key, scrubUrl(value)]);
      } else if (typeof value === "string") {
        entries.push([key, maskUuids(value)]);
      } else if (typeof value === "number" || typeof value === "boolean") {
        entries.push([key, value]);
      }
    }
    next.data = Object.fromEntries(entries);
  }
  return next;
}

function scrubException(
  exception: Exception,
  originalCode: string | undefined,
): Exception {
  const type = exception.type ? maskUuids(exception.type) : "Error";
  const code = originalCode ?? readSanitizedValueCode(type, exception.value);
  const scrubbed: Exception = {
    ...exception,
    type,
    value: code ? `${type} (${code})` : type,
  };

  if (exception.mechanism) {
    scrubbed.mechanism = {
      type: exception.mechanism.type,
      handled: exception.mechanism.handled,
    };
  }

  if (exception.stacktrace?.frames) {
    scrubbed.stacktrace = {
      ...exception.stacktrace,
      frames: exception.stacktrace.frames.map((frame) => {
        const { vars: _droppedVars, ...rest } = frame;
        void _droppedVars;
        return {
          ...rest,
          ...(rest.filename ? { filename: maskUuids(rest.filename) } : {}),
          ...(rest.abs_path ? { abs_path: maskUuids(rest.abs_path) } : {}),
        };
      }),
    };
  }

  return scrubbed;
}

function scrubContexts(
  contexts: NonNullable<ErrorEvent["contexts"]>,
): NonNullable<ErrorEvent["contexts"]> {
  const next: NonNullable<ErrorEvent["contexts"]> = {};
  for (const [contextName, contextValue] of Object.entries(contexts)) {
    if (contextName === "request" || contextName === "response") continue;
    if (!contextValue) continue;
    const cleanedEntries: [string, unknown][] = [];
    for (const [key, value] of Object.entries(contextValue)) {
      if (typeof value === "string") {
        cleanedEntries.push([key, maskUuids(value)]);
      } else if (typeof value === "number" || typeof value === "boolean") {
        cleanedEntries.push([key, value]);
      }
    }
    next[contextName] = Object.fromEntries(cleanedEntries);
  }
  return next;
}

/**
 * `beforeSend` for every runtime: request bodies, cookies, headers, query
 * strings, top-level messages, `extra`, exception messages/arguments and UUIDs
 * never leave the app; the user is only a non-UUID id; breadcrumbs lose typed
 * input, console output, request bodies and URL parameters.
 */
export function scrubEvent(event: ErrorEvent, hint?: EventHint): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.message;
  delete scrubbed.logentry;
  delete scrubbed.extra;

  if (typeof event.transaction === "string") {
    scrubbed.transaction = maskUuids(event.transaction);
  }
  if (event.request) {
    scrubbed.request = {
      method: event.request.method,
      url: event.request.url ? scrubUrl(event.request.url) : undefined,
    };
  }
  if (event.user) {
    scrubbed.user =
      event.user.id === undefined
        ? {}
        : {
            id:
              typeof event.user.id === "string"
                ? maskUuids(event.user.id)
                : event.user.id,
          };
  }
  if (event.tags) {
    scrubbed.tags = Object.fromEntries(
      Object.entries(event.tags).map(([key, value]) => [
        key,
        typeof value === "string" ? maskUuids(value) : value,
      ]),
    );
  }
  if (event.contexts) {
    scrubbed.contexts = scrubContexts(event.contexts);
  }
  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs
      .filter((b) => !DROPPED_BREADCRUMBS.has(b.category ?? ""))
      .map(scrubBreadcrumb);
  }
  if (event.exception?.values) {
    const originalCode = readSafeErrorCode(hint?.originalException);
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map((ex) =>
        scrubException(ex, originalCode),
      ),
    };
  }
  return scrubbed;
}

/**
 * An unexpected server error as Sentry may see it: its name, the Prisma code
 * and the stack frames, never the message, which can quote the values of a
 * query (CLAUDE.md §3.3).
 */
export function sanitizeError(error: unknown, code: string | undefined): Error {
  const name = error instanceof Error ? maskUuids(error.name) : typeof error;
  const safeCode = code && SAFE_CODE_PATTERN.test(code) ? code : undefined;
  const safe = new Error(safeCode ? `${name} (${safeCode})` : name);
  safe.name = name;
  const frames =
    error instanceof Error && error.stack
      ? error.stack
          .split("\n")
          .filter((line) => line.trimStart().startsWith("at "))
          .map(maskUuids)
      : [];
  safe.stack = [`${name}: ${safe.message}`, ...frames].join("\n");
  return safe;
}

// Release-health sessions measure usage, not code errors: decision 086 sends
// exceptions only. Integrations are matched by their stable `name`.
type NamedIntegration = { name: string };

/** Browser: without the integration that opens a session per page load. */
export function withoutBrowserSessions<T extends NamedIntegration>(
  integrations: T[],
): T[] {
  return integrations.filter(
    (integration) => integration.name !== "BrowserSession",
  );
}

/**
 * Node: the Next.js SDK swaps in httpIntegration({ disableIncomingRequestSpans:
 * true }), which still aggregates a session per incoming request. Same swap,
 * sessions off. Runtimes without it (edge) are left as they are.
 */
export function withoutRequestSessions<T extends NamedIntegration>(
  integrations: T[],
  httpIntegration: (options: {
    disableIncomingRequestSpans: boolean;
    sessions: boolean;
  }) => T,
): T[] {
  return integrations.map((integration) =>
    integration.name === "Http"
      ? httpIntegration({ disableIncomingRequestSpans: true, sessions: false })
      : integration,
  );
}
