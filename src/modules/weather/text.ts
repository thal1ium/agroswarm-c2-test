/** Small text helpers for module strings (Ukrainian). */

/**
 * Ukrainian plural form: 1, 21, 31… → one; 2–4, 22–24… → few; everything else
 * (0, 5–20, 25–30, 11–14, 111…) → many.
 */
export function plural(n: number, [one, few, many]: readonly [string, string, string]): string {
  const a = Math.abs(Math.trunc(n)) % 100
  const b = a % 10
  if (a >= 11 && a <= 14) return many
  if (b === 1) return one
  if (b >= 2 && b <= 4) return few
  return many
}

/** «3 розряди», «11 розрядів». */
export const counted = (n: number, forms: readonly [string, string, string]) => `${n} ${plural(n, forms)}`

export const STRIKES = ['розряд', 'розряди', 'розрядів'] as const

/** Relative countdown in sim minutes: «зараз», «через 23 хв», «через 1 год 05 хв». */
export function untilText(min: number): string {
  if (min < 0.5) return 'зараз'
  const m = Math.round(min)
  if (m < 60) return `через ${m} хв`
  return `через ${Math.floor(m / 60)} год ${String(m % 60).padStart(2, '0')} хв`
}
