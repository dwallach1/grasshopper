import { FORBIDDEN_TRADE_SYMBOLS } from './types';

/** True for a symbol that must not be shown as something to buy. */
export function isForbiddenTradeSymbol(symbol: string | null): boolean {
  if (symbol === null) return false;
  for (const banned of FORBIDDEN_TRADE_SYMBOLS) {
    if (banned === symbol) return true;
  }
  return false;
}

/**
 * A stored sentence that proposes buying PLTR. "Never PLTR" is a ban, not an idea.
 * Historical mentions ("PLTR beat and fell") stay in the ledger and off the idea list
 * only when they also use a trade verb.
 */
export function isForbiddenTradeText(symbol: string | null, text: string): boolean {
  if (isForbiddenTradeSymbol(symbol)) return true;
  if (!/\bPLTR\b/.test(text)) return false;
  if (/never\s+PLTR/i.test(text)) return false;
  return /\b(buy|bought|buying|enter|long|add|bid)\b/i.test(text);
}
