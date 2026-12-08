import { describe, expect, it } from 'vitest'
import type { XY } from '../types'
import { makeRng } from './geometry'
import { createStorm } from './storm'
import { noFlyWindows, sampleWeather, slotsOf, startOptions } from './window'

const FIELD: XY = [657, 395] // П-09
const mk = (etaMin: number) => createStorm({ type: 'thunderstorm', fromDeg: 315, etaMin, target: FIELD, simNow: 0, seq: 1, rng: makeRng(12) })

describe('weather window over a field', () => {
  it('no storms: calm slots and only «now»', () => {
    const xs = sampleWeather([], FIELD, 0, 3.4)
    const slots = slotsOf(xs)
    expect(slots).toHaveLength(12)
    expect(slots.every((s) => !s.noFly && s.kind === 'clear')).toBe(true)
    const opts = startOptions(noFlyWindows(xs), 78, { returnMin: 2 })
    expect(opts.map((o) => o.id)).toEqual(['now'])
    expect(opts[0].available).toBe(true)
  })

  it('a thunderstorm crossing the field blocks «now» and recommends window end + 10', () => {
    const s = mk(20)
    const xs = sampleWeather([s], FIELD, 0, 3.4)
    const ws = noFlyWindows(xs)
    expect(ws.length).toBeGreaterThan(0)
    const w = ws[0]
    expect(Math.abs(w.from - 20)).toBeLessThanOrEqual(4) // rain/gust may start a little before the hazard front
    const opts = startOptions(ws, 78, { returnMin: 2 })
    const now = opts.find((o) => o.id === 'now')!
    const after = opts.find((o) => o.id === 'after')!
    expect(now.available).toBe(false)
    expect(now.reason).toMatch(/перетинає .* на \d+ хв/)
    expect(after.recommended).toBe(true)
    expect(after.startMin).toBeCloseTo(w.to + 10, 5)
    expect(slotsOf(xs).some((x) => x.noFly && x.hazard)).toBe(true)
  })

  it('partial start only with at least 15 min before the window', () => {
    const soon = startOptions(noFlyWindows(sampleWeather([mk(10)], FIELD, 0, 3.4)), 78, { returnMin: 2 })
    expect(soon.find((o) => o.id === 'partial')!.available).toBe(false)
    const later = startOptions(noFlyWindows(sampleWeather([mk(45)], FIELD, 0, 3.4)), 78, { returnMin: 2 })
    const partial = later.find((o) => o.id === 'partial')!
    expect(partial.available).toBe(true)
    // heads home return + 10 min before the window
    expect(partial.untilMin!).toBeCloseTo(partial.window!.from - 12, 5)
  })
})
