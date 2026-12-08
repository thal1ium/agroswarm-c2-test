import { describe, expect, it } from 'vitest'
import type { XY } from '../types'
import { SIZE } from '../presets'
import { makeRng } from './geometry'
import { createStorm } from './storm'
import { dbzFromRate, fieldGrid, sample, sampleCape, sampleDbz, windVector, type Background } from './fields'

const BG: Background = { windMs: 3.4, windDirDeg: 315, tempC: 14 }
const SECTOR: XY = [1130, 850]
const mk = (type: 'hurricane' | 'thunderstorm' | 'tornado', etaMin = 20) =>
  createStorm({ type, ef: 3, fromDeg: 315, etaMin, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(8) })

describe('fields', () => {
  it('dBZ follows Marshall–Palmer', () => {
    expect(dbzFromRate(0)).toBe(0)
    expect(dbzFromRate(0.05)).toBe(0)
    expect(dbzFromRate(1)).toBeCloseTo(10 * Math.log10(200), 6) // 23.0
    expect(dbzFromRate(30)).toBeCloseTo(10 * Math.log10(200 * 30 ** 1.6), 6)
    expect(dbzFromRate(60)).toBeGreaterThan(dbzFromRate(30))
  })

  it('dBZ inside a thunderstorm core, zero far away', () => {
    const s = mk('thunderstorm')
    expect(sampleDbz(s.center, [s])).toBeGreaterThan(20)
    expect(sampleDbz([s.center[0] + 200_000, s.center[1]], [s])).toBe(0)
  })

  it('fields exist without storms', () => {
    for (const k of ['wind', 'cape', 'temp'] as const) expect(sample(k, SECTOR, 0, [], BG)).toBeGreaterThan(0)
    expect(sample('dbz', SECTOR, 0, [], BG)).toBe(0)
    const cape = sampleCape(SECTOR, 0, [])
    expect(cape).toBeGreaterThanOrEqual(200)
    expect(cape).toBeLessThanOrEqual(1500)
  })

  it('CAPE is boosted by convection, ring-shaped around a hurricane and low in the eye', () => {
    const th = mk('thunderstorm')
    expect(sampleCape(th.center, 10 * 60_000, [th])).toBeGreaterThan(2500)
    const h = mk('hurricane')
    const t = 10 * 60_000
    const eye = sampleCape(h.center, t, [h])
    const ring = sampleCape([h.center[0] + 50_000, h.center[1]], t, [h])
    expect(eye).toBeLessThan(400)
    expect(ring).toBeGreaterThan(eye + 1000)
  })

  it('wind turns counter-clockwise around a hurricane', () => {
    const h = mk('hurricane')
    const t = 10 * 60_000
    const R = SIZE.hurricane.eye * 2.5
    for (const a of [0, 90, 180, 270]) {
      const rad = (a * Math.PI) / 180
      const d: XY = [Math.cos(rad) * R, Math.sin(rad) * R]
      const [u, v] = windVector([h.center[0] + d[0], h.center[1] + d[1]], t, [h], { ...BG, windMs: 0 })
      // z of (offset × wind) > 0 means CCW in a y-north frame (on screen y points down, the look is the same)
      expect(d[0] * v - d[1] * u).toBeGreaterThan(0)
      // and a bit of inflow towards the centre
      expect(d[0] * u + d[1] * v).toBeLessThan(0)
    }
    // east of the centre the air moves north
    const [, vn] = windVector([h.center[0] + R, h.center[1]], t, [h], { ...BG, windMs: 0 })
    expect(vn).toBeGreaterThan(20)
  })

  it('background wind blows from its meteorological direction', () => {
    const [u, v] = windVector(SECTOR, 0, [], { windMs: 5, windDirDeg: 270, tempC: 10 }) // from the west
    expect(u).toBeCloseTo(5, 6)
    expect(Math.abs(v)).toBeLessThan(1e-9)
  })

  it('grid sampling returns a value per cell', () => {
    const s = mk('thunderstorm')
    const g = fieldGrid('dbz', 20, 10, (i, j) => [s.center[0] + (i - 10) * 2000, s.center[1] + (5 - j) * 2000], 0, [s], BG)
    expect(g).toHaveLength(200)
    expect(Math.max(...g)).toBeGreaterThan(20)
  })
})
