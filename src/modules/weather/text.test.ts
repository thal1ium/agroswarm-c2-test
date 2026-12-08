import { describe, expect, it } from 'vitest'
import { STRIKES, counted, plural, untilText } from './text'

describe('plural', () => {
  it('Ukrainian forms', () => {
    const f = ['розряд', 'розряди', 'розрядів'] as const
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, f))).toEqual([
      'розряд', 'розряди', 'розрядів', 'розрядів', 'розрядів', 'розряд', 'розряди', 'розрядів', 'розрядів',
    ])
    expect(plural(0, f)).toBe('розрядів')
    expect(plural(104, f)).toBe('розряди')
    expect(counted(2, STRIKES)).toBe('2 розряди')
  })
  it('countdown text', () => {
    expect(untilText(0.2)).toBe('зараз')
    expect(untilText(23)).toBe('через 23 хв')
    expect(untilText(65)).toBe('через 1 год 05 хв')
  })
})
