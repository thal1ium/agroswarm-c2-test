import { describe, expect, it } from 'vitest'
import { basis, circle, corridor, fromFrame, intervalsAt, makeRng, pointInPoly, pointInShape, ring, toFrame } from './geometry'
import type { XY } from '../types'

describe('geometry', () => {
  it('frame round-trips and points forward along the heading', () => {
    const c: XY = [100, -50]
    for (const h of [0, 45, 135, 270]) {
      const p: XY = [1234, 567]
      const q = fromFrame(c, h, toFrame(c, h, p))
      expect(q[0]).toBeCloseTo(p[0], 6)
      expect(q[1]).toBeCloseTo(p[1], 6)
    }
    // heading east: forward is +x, right is −y (south)
    const { f, r } = basis(90)
    expect(f[0]).toBeCloseTo(1)
    expect(r[1]).toBeCloseTo(-1)
  })

  it('point in polygon honours holes', () => {
    const donut = ring(10, 100)
    expect(pointInPoly(donut, [50, 0])).toBe(true)
    expect(pointInPoly(donut, [0, 0])).toBe(false)
    expect(pointInPoly(donut, [0, 120])).toBe(false)
    expect(pointInShape([donut, { outer: circle(0, 0, 5) }], [0, 0])).toBe(true)
  })

  it('intervals along a vertical line', () => {
    const iv = intervalsAt([ring(10, 100)], 0)
    expect(iv).toHaveLength(2)
    expect(iv[0][0]).toBeCloseTo(-100, 0)
    expect(iv[1][1]).toBeCloseTo(100, 0)
    // overlapping parts merge
    const merged = intervalsAt([{ outer: circle(0, 0, 10) }, { outer: circle(0, 15, 10) }], 0)
    expect(merged).toHaveLength(1)
    expect(intervalsAt([{ outer: circle(0, 0, 10) }], 50)).toHaveLength(0)
  })

  it('corridor buffers a polyline', () => {
    const outline = corridor([[0, 0], [1000, 0], [2000, 0]], 100)
    expect(pointInPoly({ outer: outline }, [1000, 90])).toBe(true)
    expect(pointInPoly({ outer: outline }, [1000, 120])).toBe(false)
    expect(pointInPoly({ outer: outline }, [-90, 0])).toBe(true)
  })

  it('rng is deterministic', () => {
    const a = makeRng(7)
    const b = makeRng(7)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})
