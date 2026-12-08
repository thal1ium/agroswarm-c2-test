import { describe, expect, it } from 'vitest'
import type { XY } from '../types'
import { makeRng } from './geometry'
import { createStorm } from './storm'
import { beaufort, categoryOf, coneOutline, coneRadius, etaSpreadMin, forecastTrack, markerPlan, pickStep, recordHistory, saffirSimpson, seedHistory } from './track'

const SECTOR: XY = [1130, 850]
const mk = (type: 'hurricane' | 'thunderstorm' | 'tornado' | 'windstorm', etaMin = 20) =>
  createStorm({ type, ef: 2, fromDeg: 315, etaMin, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(5) })

describe('track categories', () => {
  it('Saffir–Simpson thresholds', () => {
    expect([32.9, 33, 42.9, 43, 49.9, 50, 57.9, 58, 69.9, 70].map(saffirSimpson)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5])
    expect(categoryOf('hurricane', 20).label).toBe('TS')
    expect(categoryOf('hurricane', 60).label).toBe('4')
  })
  it('Beaufort 10–12 for windstorms, EF for tornadoes, dots for the rest', () => {
    expect([24.5, 28.4, 28.5, 32.6, 32.7].map(beaufort)).toEqual([10, 10, 11, 11, 12])
    expect(categoryOf('windstorm', 30).label).toBe('11')
    expect(categoryOf('tornado', 55, 2).label).toBe('EF2')
    expect(categoryOf('thunderstorm', 25).scale).toBe('dot')
    expect(categoryOf('squall', 25).label).toBe('')
  })
})

describe('forecast and cone', () => {
  it('marker step leaves 5–7 forecast points for long storms', () => {
    expect(pickStep(30)).toBe(5)
    expect(pickStep(100)).toBe(15)
    expect(pickStep(400)).toBe(60)
    for (const h of [25, 40, 70, 110, 200, 420, 600, 720]) {
      const { n } = markerPlan(h)
      expect(n).toBeLessThanOrEqual(7)
      expect(n).toBeGreaterThanOrEqual(5)
    }
    const f = forecastTrack(mk('hurricane'), 0, SECTOR)
    expect(f.points.length - 1).toBeGreaterThanOrEqual(5)
    expect(f.points.length - 1).toBeLessThanOrEqual(7)
  })

  it('cone widens with forecast time', () => {
    const s = mk('hurricane')
    expect(coneRadius(s, 60)).toBeGreaterThan(coneRadius(s, 0))
    const f = forecastTrack(s, 0, SECTOR)
    for (let i = 1; i < f.points.length; i++) expect(f.points[i].radiusM).toBeGreaterThan(f.points[i - 1].radiusM)
    expect(f.cone.length).toBeGreaterThan(f.points.length * 2)
    expect(coneOutline([{ pos: [0, 0], radiusM: 1 }])).toEqual([])
  })

  it('points where the hazard covers the sector are flagged; ETA gets ± minutes', () => {
    const s = mk('hurricane')
    const f = forecastTrack(s, 0, SECTOR)
    expect(f.points.some((p) => p.hits)).toBe(true)
    expect(etaSpreadMin(s, 60)).toBeGreaterThan(etaSpreadMin(s, 10))
  })

  it('history: seeded behind the storm, recorded once per step', () => {
    const s = mk('windstorm')
    seedHistory(s, 0)
    expect(s.history).toHaveLength(4)
    expect(s.history![3].t).toBeLessThan(0)
    recordHistory(s, 0)
    recordHistory(s, 1000)
    expect(s.history).toHaveLength(5)
    recordHistory(s, s.historyStepMin! * 60_000)
    expect(s.history).toHaveLength(6)
  })
})
