import { describe, expect, it } from 'vitest'
import { EF_CORRIDOR_M, PRESETS, SIZE, STORM_TYPES } from '../presets'
import type { EF, StormType, XY } from '../types'
import { makeRng, shapeBounds } from './geometry'
import { createStorm, inCorridor, inHazard, intensity, isFinished, stepStorm, windAt } from './storm'
import { etaToPoint } from './eta'

const SECTOR: XY = [1130, 850]
const EFS: EF[] = [0, 1, 2, 3, 4, 5]
const cases: { type: StormType; ef?: EF }[] = [
  ...STORM_TYPES.filter((t) => t !== 'tornado').map((type) => ({ type })),
  ...EFS.map((ef) => ({ type: 'tornado' as const, ef })),
]

/** Steps the storm with the simulator clock until the point is inside the hazard zone. */
function minutesUntilHit(type: StormType, ef: EF | undefined, etaMin: number, fromDeg: number, seed: number) {
  const rng = makeRng(seed)
  let now = 1_000_000
  const s = createStorm({ type, ef, fromDeg, etaMin, target: SECTOR, simNow: now, seq: 1, rng })
  const dt = 10
  for (let t = 0; t < 120 * 60; t += dt) {
    if (inHazard(s, SECTOR)) return { s, min: t / 60 }
    now += dt * 1000
    stepStorm(s, dt, now, rng)
  }
  return { s, min: Infinity }
}

describe('storm generation', () => {
  for (const c of cases) {
    const name = c.type === 'tornado' ? `tornado EF${c.ef}` : c.type
    it(`${name}: hazard front reaches the sector in ETA ±2 min`, () => {
      for (const [eta, from, seed] of [[20, 315, 1], [5, 0, 2], [45, 135, 3], [60, -1, 4]] as const) {
        const { min } = minutesUntilHit(c.type, c.ef, eta, from, seed)
        expect(Math.abs(min - eta)).toBeLessThanOrEqual(2)
      }
    })
  }

  it('ETA computed analytically matches the requested ETA', () => {
    for (const c of cases) {
      const s = createStorm({ type: c.type, ef: c.ef, fromDeg: 315, etaMin: 20, target: SECTOR, simNow: 0, seq: 3, rng: makeRng(9) })
      const w = etaToPoint(s, SECTOR, { simNow: 0 })
      expect(w).not.toBeNull()
      expect(w!.from).toBeCloseTo(20, 1)
      expect(w!.to).toBeGreaterThan(w!.from)
    }
  })

  it('every type follows its preset', () => {
    for (const c of cases) {
      const s = createStorm({ type: c.type, ef: c.ef, fromDeg: 315, etaMin: 20, target: SECTOR, simNow: 0, seq: 7, rng: makeRng(11) })
      const p = PRESETS[c.type]
      expect(s.id).toBe(`${p.prefix}-7`)
      const kmh = s.speedMs * 3.6
      expect(kmh).toBeGreaterThanOrEqual(p.speedKmh[0])
      expect(kmh).toBeLessThanOrEqual(p.speedKmh[1])
      // approaching from the NW means moving to the SE (±8° scatter)
      expect(Math.abs(s.headingDeg - 135)).toBeLessThanOrEqual(8)
      expect(s.bands.length).toBeGreaterThan(0)
      expect(s.phenomena.length).toBeGreaterThan(0)
      if (c.type !== 'tornado') {
        expect(s.windMs).toBeGreaterThanOrEqual(p.windMs[0])
        expect(s.windMs).toBeLessThanOrEqual(p.windMs[1])
      }
    }
  })

  it('shapes match the size table', () => {
    const mk = (type: StormType) => createStorm({ type, fromDeg: 0, etaMin: 20, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(5) })
    const th = shapeBounds(mk('thunderstorm').bands.filter((b) => b.level === 0).map((b) => b.poly))
    expect((th.maxU - th.minU) / 1000).toBeGreaterThan(17)
    expect((th.maxU - th.minU) / 1000).toBeLessThan(23)
    expect((th.maxV - th.minV) / 1000).toBeGreaterThan(10)
    expect((th.maxV - th.minV) / 1000).toBeLessThan(14)
    const sq = shapeBounds(mk('squall').hazard)
    expect((sq.maxU - sq.minU) / 1000).toBeCloseTo(40, 0)
    const hu = mk('hurricane')
    expect(hu.eyeM).toBe(SIZE.hurricane.eye)
    expect(shapeBounds(hu.hazard).maxV).toBeCloseTo(SIZE.hurricane.hazardR, -3)
    expect(mk('thunderstorm').hail).toBeDefined()
    expect(mk('thunderstorm').front?.length).toBeGreaterThan(2)
  })

  it('tornado corridor widens with EF', () => {
    const widths = EFS.map((ef) => createStorm({ type: 'tornado', ef, fromDeg: 0, etaMin: 20, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(3) }).corridorM!)
    expect(widths).toEqual(EFS.map((ef) => EF_CORRIDOR_M[ef]))
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1])
  })

  it('tornado vortex is aimed at the target and leaves a track', () => {
    const rng = makeRng(21)
    let now = 0
    const s = createStorm({ type: 'tornado', ef: 3, fromDeg: 315, etaMin: 10, target: SECTOR, simNow: now, seq: 1, rng })
    const n0 = s.track.length
    expect(n0).toBeGreaterThan(5)
    let hit = false
    for (let t = 0; t < 40 * 60; t += 10) {
      now += 10_000
      stepStorm(s, 10, now, rng)
      if (inCorridor(s, SECTOR)) hit = true
    }
    expect(hit).toBe(true)
    expect(s.track.length).toBeGreaterThan(n0)
  })

  it('life cycle: grows, holds, decays and finishes', () => {
    const s = createStorm({ type: 'thunderstorm', fromDeg: 0, etaMin: 20, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(1) })
    expect(intensity(s, 0)).toBeLessThan(1)
    expect(intensity(s, 20 * 60_000)).toBe(1)
    expect(isFinished(s, s.bornAt + s.lifeMin * 60_000 + 1, SECTOR)).toBe(true)
  })

  it('wind: storm gusts inside the hazard, none far away', () => {
    const s = createStorm({ type: 'windstorm', fromDeg: 0, etaMin: 20, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(2) })
    // Beaufort 10–11 in the middle of the zone
    expect(windAt(s, s.center, 10 * 60_000)).toBeGreaterThanOrEqual(24.5)
    expect(windAt(s, [500_000, 500_000], 10 * 60_000)).toBe(0)
  })
})
