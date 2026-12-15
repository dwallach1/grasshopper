import { formatUsd, signedAmount } from '../money-units';

/** Ledger dollars, two cents, half-up. Null stays null — never "$0.00" for a missing cell. */
export function moneyText(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return formatUsd(value);
}

export function signedMoneyText(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return signedAmount(value, 'USD');
}

/** Percent points already, the way lot_daily_marks stores 0.62 for 0.62%. */
export function pctPoints(value: number | null, digits = 2): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return `${value.toFixed(digits)}%`;
}

/** Signed percent points. The minus is U+2212 so a loss is not a hyphenated word. */
export function signedPctPoints(value: number | null, digits = 2): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

/** Fraction to a signed percent.  -0.0566 → "−5.66%". */
export function signedFractionPct(value: number | null, digits = 2): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return signedPctPoints(value * 100, digits);
}
