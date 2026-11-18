import Decimal from "decimal.js";

// Configure high-precision decimal arithmetic (36 significant digits, banker's rounding)
Decimal.set({
  precision: 36,
  rounding: Decimal.ROUND_HALF_EVEN,
  toExpNeg: -18,
  toExpPos: 30,
});

export type DecimalInput = string | number | Decimal;

/**
 * Converts a string, Decimal, or safe integer into a fixed-precision Decimal.
 * Rejects NaN, Infinity, or unsafe non-integer floats passed as raw numbers.
 */
export function d(value: DecimalInput): Decimal {
  if (value instanceof Decimal) {
    if (!value.isFinite()) throw new Error("Non-finite decimal value.");
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Non-finite numeric value.");
    }
    // Warn/convert via string to avoid accidental binary float drift
    return new Decimal(value.toString());
  }
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Empty decimal string.");
  const dec = new Decimal(trimmed);
  if (!dec.isFinite()) throw new Error(`Invalid decimal value: ${value}`);
  return dec;
}

export function zero(): Decimal {
  return new Decimal(0);
}

export function add(a: DecimalInput, b: DecimalInput): Decimal {
  return d(a).plus(d(b));
}

export function sub(a: DecimalInput, b: DecimalInput): Decimal {
  return d(a).minus(d(b));
}

export function mul(a: DecimalInput, b: DecimalInput): Decimal {
  return d(a).times(d(b));
}

export function div(a: DecimalInput, b: DecimalInput): Decimal {
  const divisor = d(b);
  if (divisor.isZero()) {
    throw new Error("Division by zero in financial calculation.");
  }
  return d(a).dividedBy(divisor);
}

export function pctOf(amount: DecimalInput, percent: DecimalInput): Decimal {
  return mul(amount, div(percent, "100"));
}

export function eq(a: DecimalInput, b: DecimalInput): boolean {
  return d(a).equals(d(b));
}

export function gt(a: DecimalInput, b: DecimalInput): boolean {
  return d(a).greaterThan(d(b));
}

export function gte(a: DecimalInput, b: DecimalInput): boolean {
  return d(a).greaterThanOrEqualTo(d(b));
}

export function lt(a: DecimalInput, b: DecimalInput): boolean {
  return d(a).lessThan(d(b));
}

export function lte(a: DecimalInput, b: DecimalInput): boolean {
  return d(a).lessThanOrEqualTo(d(b));
}

export function sumDecimals(values: DecimalInput[]): Decimal {
  return values.reduce<Decimal>((acc, val) => acc.plus(d(val)), zero());
}

/**
 * Formats to PostgreSQL NUMERIC(36, 18) canonical string (up to 18 decimal places, rounded down for payouts or half-even for accounting).
 */
export function toDbNumeric(
  value: DecimalInput,
  scale = 8,
  rounding: Decimal.Rounding = Decimal.ROUND_DOWN
): string {
  return d(value).toDecimalPlaces(scale, rounding).toFixed(scale);
}

/**
 * Formats USDT amounts cleanly for display without floating-point rounding bugs.
 */
export function formatUsdt(value: DecimalInput, decimals = 2): string {
  const rounded = d(value).toDecimalPlaces(decimals, Decimal.ROUND_DOWN);
  const [intPart, fracPart = ""] = rounded.toFixed(decimals).split(".");
  const withCommas = (intPart ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimals > 0 ? `${withCommas}.${fracPart}` : withCommas;
}

/**
 * Parses on-chain token integer base units (e.g. 6 decimals on TRC20 USDT, 18 decimals on BEP20 USDT) into canonical decimal string.
 */
export function fromTokenBaseUnits(rawUnits: string | bigint, tokenDecimals: number): Decimal {
  const rawStr = typeof rawUnits === "bigint" ? rawUnits.toString() : rawUnits;
  if (!/^\d+$/.test(rawStr)) {
    throw new Error(`Invalid raw token units: ${rawStr}`);
  }
  const divisor = new Decimal(10).pow(tokenDecimals);
  return new Decimal(rawStr).dividedBy(divisor);
}

export { Decimal };
