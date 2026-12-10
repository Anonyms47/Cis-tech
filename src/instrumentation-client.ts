/**
 * Exécuté par Next.js dans le navigateur avant le code de l'application.
 *
 * Zod 4 détecte au premier `parse` d'un objet si `new Function("")` est permis, pour compiler
 * des validateurs plus rapides. Notre CSP interdit `eval` (aucun 'unsafe-eval' en production) :
 * la tentative est refusée, et Firefox la signale comme une violation CSP dans la console.
 * Le mode `jitless` supprime la tentative ; le coût est négligeable pour nos petits formulaires.
 * Côté serveur (sans CSP), le mode JIT par défaut est conservé.
 */
import { z } from "zod";

z.config({ jitless: true });
