/** Amounts are entered in rupees and compared as integer paise, so floating point never decides an outcome. */
export const CURRENCY = "INR";
export const MAX_AMOUNT = 1_000_000_000;

export function hasAtMostTwoDecimals(value: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(2)) === value;
}

export function toMinor(major: number): number {
  return Math.round(major * 100);
}

export function toMajor(minor: number): number {
  return minor / 100;
}

const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 });
const precise = new Intl.NumberFormat("en-IN", { style: "currency", currency: CURRENCY, minimumFractionDigits: 2 });

export function formatMinor(minor: number): string {
  return (minor % 100 === 0 ? whole : precise).format(minor / 100);
}

export function formatMajor(major: number): string {
  return formatMinor(toMinor(major));
}

/** ₹4.2L / ₹1.3Cr style, for tight spaces. */
export function formatCompact(minor: number): string {
  const v = minor / 100;
  const trim = (n: number) => String(Number(n.toFixed(n >= 100 ? 0 : 1)));
  if (v >= 1e7) return `₹${trim(v / 1e7)}Cr`;
  if (v >= 1e5) return `₹${trim(v / 1e5)}L`;
  if (v >= 1e3) return `₹${trim(v / 1e3)}K`;
  return `₹${trim(v)}`;
}
