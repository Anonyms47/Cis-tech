# Exécution du dossier maître — registre de suivi

Source normative : [`docs/master/`](../master/) (dossier maître v1.0, copie intacte, SHA-256 vérifiés).

| Fichier                                          | Rôle                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| [`PLAN.md`](PLAN.md)                             | Plan de travail par phase, gates et **point de reprise**                |
| [`TRACEABILITY.csv`](TRACEABILITY.csv)           | Matrice d'acceptation (une ligne par exigence, statut, preuve, blocage) |
| [`EXECUTION_LOG.md`](EXECUTION_LOG.md)           | Journal d'exécution par phase (modèle `quality/EXECUTION_LOG_TEMPLATE`) |
| [`BLOCKERS.md`](BLOCKERS.md)                     | Registre des blocages externes et des actions humaines attendues        |
| [`REPO_INVENTORY.md`](REPO_INVENTORY.md)         | État du dépôt à la reprise                                              |
| [`CATALOG_EXTRACTION.md`](CATALOG_EXTRACTION.md) | Collecte du catalogue public : méthode, résultats, anomalies            |

Statuts autorisés : `NON_COMMENCÉ`, `EN_COURS`, `RÉUSSI`, `ÉCHEC`, `BLOQUÉ`, `NON_APPLICABLE` (motif).
Un statut `RÉUSSI` exige une commande réellement exécutée et sa preuve. Les décisions sont
consignées dans [`docs/DECISIONS.md`](../DECISIONS.md) (registre unique du dépôt).
