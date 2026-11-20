/**
 * Royalty 7 withdrawal & investment terms (shared by server and UI).
 * - Minimum investment: 10 USDT
 * - Minimum withdrawal: 10 USDT
 * - Allowed withdrawal steps: 10, 20 … 90, 100, 200 … 900, 1000, 2000 … 9000, 10000 …
 *   (a single non-zero leading digit followed only by zeros, at least two digits)
 * - Withdrawal fee: 0% (no withdrawal fee — users receive 100% of the requested amount)
 */
export const MIN_INVESTMENT_USDT = 10;
export const MIN_WITHDRAWAL_USDT = 10;
export const WITHDRAWAL_FEE_PERCENT = 0;

export function isAllowedWithdrawalAmount(raw: string | number): boolean {
  const s = String(raw).trim().replace(/\.0+$/, "");
  return /^[1-9]0+$/.test(s);
}

export function allowedWithdrawalOptions(maxAmount: number): number[] {
  const out: number[] = [];
  for (let base = 10; base <= maxAmount && base <= 1e12; base *= 10) {
    for (let k = 1; k <= 9; k++) {
      const v = k * base;
      if (v > maxAmount) return out;
      out.push(v);
    }
  }
  return out;
}

export function computeWithdrawalFee(amount: number) {
  const fee = Math.round(amount * WITHDRAWAL_FEE_PERCENT) / 100;
  return { fee, net: Math.round((amount - fee) * 100) / 100 };
}
