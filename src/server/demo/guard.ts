import "server-only";

import { getServerEnv } from "@/config/env.server";

import { assertRealOperationAllowed, type RealOperation } from "./policy";

/** À appeler en tête de toute action serveur ayant un effet réel. */
export function requireRealOperation(operation: RealOperation): void {
  assertRealOperationAllowed(getServerEnv(), operation);
}
