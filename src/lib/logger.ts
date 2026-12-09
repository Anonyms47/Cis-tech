/**
 * Journalisation structurée avec expurgation des données sensibles.
 * Ne jamais journaliser de secrets, mots de passe, jetons, ni données personnelles brutes.
 */
type Level = "debug" | "info" | "warn" | "error";

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|service[-_]?role|phone|t[ée]l[ée]phone|email|address|adresse|card|iban/i;

const REDACTED = "[expurgé]";

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[profondeur max]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        SENSITIVE_KEY.test(key) ? REDACTED : redact(entry, depth + 1),
      ]),
    );
  }
  return value;
}

function write(level: Level, message: string, context?: Record<string, unknown>) {
  const entry = {
    level,
    message,
    time: new Date().toISOString(),
    ...(context ? { context: redact(context) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else console.warn(line);
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => {
    if (process.env.NODE_ENV !== "production") write("debug", message, context);
  },
  info: (message: string, context?: Record<string, unknown>) => write("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => write("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => write("error", message, context),
};
