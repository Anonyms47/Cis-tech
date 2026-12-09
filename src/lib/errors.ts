/**
 * Erreurs applicatives. Seul `publicMessage` peut être montré à l'utilisateur ;
 * le détail technique reste dans les journaux (expurgés).
 */
export type AppErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "DEMO_RESTRICTED"
  | "INTERNAL";

const PUBLIC_MESSAGES: Record<AppErrorCode, string> = {
  VALIDATION: "Certaines informations sont invalides.",
  UNAUTHENTICATED: "Veuillez vous connecter pour continuer.",
  FORBIDDEN: "Vous n'avez pas accès à cette ressource.",
  NOT_FOUND: "Élément introuvable.",
  CONFLICT: "L'opération n'a pas pu aboutir. Veuillez réessayer.",
  RATE_LIMITED: "Trop de tentatives. Veuillez patienter un instant.",
  DEMO_RESTRICTED: "Action désactivée dans la démonstration.",
  INTERNAL: "Une erreur inattendue est survenue.",
};

const HTTP_STATUS: Record<AppErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  DEMO_RESTRICTED: 403,
  INTERNAL: 500,
};

export class AppError extends Error {
  override name = "AppError";
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, internalMessage?: string, options?: { cause?: unknown }) {
    super(internalMessage ?? code, options);
    this.code = code;
  }

  get publicMessage(): string {
    return PUBLIC_MESSAGES[this.code];
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }
}

/** Convertit n'importe quelle erreur en réponse publique générique, sans fuite d'information. */
export function toPublicError(error: unknown): {
  code: AppErrorCode;
  message: string;
  status: number;
} {
  const appError = error instanceof AppError ? error : new AppError("INTERNAL");
  return { code: appError.code, message: appError.publicMessage, status: appError.status };
}
