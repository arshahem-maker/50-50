import { toCents } from '@agent-wallet/core';

/** Parses a euro input ("25", "25,50", "€25.50") into integer cents. Throws AgentWalletError on bad input. */
export function EuroInputSchemaValue(input: string): number {
  return toCents(input);
}
