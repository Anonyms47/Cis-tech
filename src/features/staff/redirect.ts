/**
 * Destination après connexion : uniquement un chemin interne de la console.
 * Refuse les URL absolues, les chemins protocole-relatifs (`//hôte`) et les antislashs,
 * qui permettraient une redirection ouverte vers un site tiers.
 */
export function safeAdminPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 300) return "/admin";
  if (!/^\/admin(?:[/?#]|$)/.test(value)) return "/admin";
  if (value.includes("\\") || value.includes("//") || /[\u0000-\u001f]/.test(value))
    return "/admin";
  if (value.startsWith("/admin/connexion")) return "/admin";
  return value;
}
