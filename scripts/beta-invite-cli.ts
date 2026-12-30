export type BetaInviteCliOptions = {
  maxUses: number;
  expiresInDays: number;
  label: string | null;
};

const DEFAULT_MAX_USES = 1;
const MAX_ALLOWED_USES = 100;
const DEFAULT_EXPIRES_DAYS = 7;
const MAX_EXPIRES_DAYS = 90;
const MAX_LABEL_LENGTH = 80;

function parsePositiveInt(
  raw: string | undefined,
  flag: string,
  max: number,
): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error(`${flag} must be an integer between 1 and ${max}`);
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${flag} must be an integer between 1 and ${max}`);
  }
  return value;
}

export function parseBetaInviteArgs(
  argv: readonly string[],
): BetaInviteCliOptions {
  let maxUses = DEFAULT_MAX_USES;
  let expiresInDays = DEFAULT_EXPIRES_DAYS;
  let label: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--uses") {
      maxUses = parsePositiveInt(next, "--uses", MAX_ALLOWED_USES);
      index += 1;
    } else if (arg === "--days") {
      expiresInDays = parsePositiveInt(next, "--days", MAX_EXPIRES_DAYS);
      index += 1;
    } else if (arg === "--label") {
      const trimmed = next?.trim() ?? "";
      if (!trimmed || trimmed.length > MAX_LABEL_LENGTH) {
        throw new Error(
          `--label must be 1 to ${MAX_LABEL_LENGTH} characters long`,
        );
      }
      label = trimmed;
      index += 1;
    } else {
      throw new Error(
        `Unknown argument: ${arg}. Use --uses <1-100> --days <1-90> --label <text>.`,
      );
    }
  }

  return { maxUses, expiresInDays, label };
}

export function formatCreatedInviteOutput(input: {
  formattedCode: string;
  maxUses: number;
  expiresAt: Date;
  label: string | null;
}): string {
  const lines = [
    `Código de invitación beta (se muestra una sola vez): ${input.formattedCode}`,
    `Usos máximos: ${input.maxUses}`,
    `Caduca (UTC): ${input.expiresAt.toISOString()}`,
  ];
  if (input.label) lines.push(`Etiqueta: ${input.label}`);
  lines.push("En la base de datos solo se guarda su hash SHA-256.");
  return `${lines.join("\n")}\n`;
}
