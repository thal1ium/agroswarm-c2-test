import { describe, expect, it } from 'vitest'
import type { XY } from '../types'
import { fromFrame, makeRng } from './geometry'
import { createStorm } from './storm'
import { phenomenaAt, stormAtPoint } from './phenomena'

const T: XY = [1130, 850]
const mk = (type: 'thunderstorm' | 'hurricane' | 'tornado' | 'windstorm') =>
  createStorm({ type, ef: 1, fromDeg: 315, etaMin: 20, target: T, simNow: 0, seq: 1, rng: makeRng(3) })
const centreOf = (pts: XY[]): XY => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length]

describe('phenomena at a point', () => {
  it('inside the hail core: hail and heavy rain are listed', () => {
    const s = mk('thunderstorm')
    const p = fromFrame(s.center, s.headingDeg, centreOf(s.hail!.outer))
    const kinds = phenomenaAt(s, p, 60_000).map((x) => x.kind)
    expect(kinds).toContain('hail')
    expect(kinds).toContain('precip')
    expect(phenomenaAt(s, p, 60_000).find((x) => x.kind === 'precip')!.label).toBe('Злива')
  })

  it('outside the storm: nothing', () => {
    const s = mk('thunderstorm')
    const far: XY = [s.center[0] + 300_000, s.center[1]]
    expect(phenomenaAt(s, far, 60_000)).toEqual([])
    expect(stormAtPoint([s], far, 60_000)).toBeNull()
  })

  it('hurricane eye, eyewall and the tornado vortex', () => {
    const h = mk('hurricane')
    expect(phenomenaAt(h, h.center, 60_000).map((x) => x.kind)).toContain('eye')
    expect(phenomenaAt(h, [h.center[0] + 27_000, h.center[1]], 60_000).map((x) => x.kind)).toContain('eyewall')
    const t = mk('tornado')
    const v = fromFrame(t.center, t.headingDeg, t.vortex!)
    const kinds = phenomenaAt(t, v, 60_000).map((x) => x.kind)
    expect(kinds).toContain('vortex')
    expect(kinds).toContain('tornado_corridor')
  })

  it('windstorm: strong wind', () => {
    const w = mk('windstorm')
    expect(phenomenaAt(w, w.center, 600_000).map((x) => x.kind)).toContain('strong_wind')
  })
})
