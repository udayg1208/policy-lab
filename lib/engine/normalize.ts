/**
 * Canonical form for comparing names: Unicode-normalised, lower case, punctuation and
 * spacing removed. "Quick-Gifts  Ltd." and "quickgifts ltd" are the same vendor.
 * Matching is exact on this form, never "contains", so restricting "Orbit" does not
 * also block "Orbital Freight".
 */
export function normalizeName(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}
