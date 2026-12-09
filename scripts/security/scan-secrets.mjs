#!/usr/bin/env node
/**
 * Détection de secrets accidentellement versionnés (fichiers suivis par Git + fichiers
 * en attente). Complète gitleaks exécuté en CI. Ne divulgue jamais la valeur trouvée.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const RULES = [
  { name: "Clé secrète Supabase", re: /sb_secret_[A-Za-z0-9_-]{16,}/ },
  {
    name: "JWT (ex. clé service_role historique)",
    re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  },
  { name: "Clé privée", re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { name: "Jeton GitHub", re: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: "Clé AWS", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Clé Stripe/API live", re: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}/ },
  { name: "Jeton Slack", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: "URL avec identifiants", re: /\b[a-z]+:\/\/[^\s:@/]+:[^\s:@/]{8,}@[^\s]+/ },
  {
    name: "Variable sensible renseignée",
    re: /^(?:SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|PREVIEW_BASIC_AUTH_PASSWORD|RATE_LIMIT_REDIS_REST_TOKEN)=\S+/m,
  },
];

const IGNORED = [
  /^pnpm-lock\.yaml$/,
  /\.(png|ico|webp|avif|woff2?|zip)$/,
  /^scripts\/security\/scan-secrets\.mjs$/,
];

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean)
  .filter((file) => !IGNORED.some((re) => re.test(file)));

const findings = [];
for (const file of files) {
  let content;
  try {
    if (statSync(file).size > 2_000_000) continue;
    content = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const lines = content.split("\n");
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.re.test(line)) findings.push(`${file}:${index + 1} — ${rule.name}`);
    }
  });
}

if (findings.length > 0) {
  console.error(`✖ ${findings.length} secret(s) potentiel(s) détecté(s) (valeurs masquées) :`);
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}
console.log(`✓ Aucun secret détecté dans ${files.length} fichiers.`);
