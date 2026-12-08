import { describe, expect, it } from 'vitest'
import type { Target, XY } from '../types'
import { makeRng } from './geometry'
import { createStorm } from './storm'
import { airLevel, assess, baseLevel, groundLevel, levelRank, rtbLevel } from './impact'

const SECTOR: XY = [1130, 850]
const storm = (type: 'thunderstorm' | 'tornado' | 'windstorm' | 'squall', ef?: 0 | 1 | 2 | 3 | 4 | 5, etaMin = 18) =>
  createStorm({ type, ef, fromDeg: 315, etaMin, target: SECTOR, simNow: 0, seq: 1, rng: makeRng(4) })

describe('alert levels', () => {
  it('swarm cannot finish the mission: warning, decide by ETA − return − 10', () => {
    // spec: 41 min of mission left, 6 min to fly back, front in 18 min
    const r = airLevel(18, 6, 41)
    expect(r.level).toBe('warning')
    expect(r.decideByMin).toBe(2)
  })

  it('escalates to critical once ETA < return + 10', () => {
    expect(airLevel(15.9, 6, 41).level).toBe('critical')
    expect(airLevel(16, 6, 41).level).toBe('warning')
  })

  it('swarm that finishes before the front and is far from it: info', () => {
    expect(airLevel(90, 6, 30).level).toBe('info')
  })

  it('rtb swarm: makes it / tight / does not make it', () => {
    expect(rtbLevel(22, 4).level).toBe('info')
    expect(rtbLevel(10, 4).level).toBe('warning')
    expect(rtbLevel(3, 4).level).toBe('critical')
  })

  it('swarm at the base: unsheltered under hail is a warning, sheltered is info', () => {
    const s = storm('thunderstorm')
    expect(baseLevel(22, s, false).status).toBe('unsheltered')
    expect(baseLevel(22, s, false).level).toBe('warning')
    expect(baseLevel(22, s, true).level).toBe('info')
    expect(baseLevel(90, s, false).level).toBe('info')
  })

  it('ground: warning within 60 min, critical for severe storms within 15', () => {
    expect(groundLevel(40, storm('thunderstorm'), true).level).toBe('warning')
    expect(groundLevel(10, storm('thunderstorm'), true).level).toBe('warning')
    expect(groundLevel(10, storm('tornado', 2), true).level).toBe('critical')
    expect(groundLevel(10, storm('tornado', 1), true).level).toBe('warning')
    expect(groundLevel(10, storm('windstorm'), true).level).toBe('critical')
    expect(groundLevel(80, storm('windstorm'), true).level).toBe('info')
  })
})

describe('assess', () => {
  const swarmA: Target = { id: 'SW-A', name: 'Рій A', kind: 'air', pos: SECTOR, context: 'П-14 · у повітрі', fieldId: 'P-14', missionLeftMin: 41, returnMin: 6 }
  const swarmC: Target = { id: 'SW-C', name: 'Рій C', kind: 'base', pos: [-160, 820], context: 'База-1 · зарядка' }
  const k01: Target = { id: 'K-01', name: 'К-01', kind: 'ground', pos: [1680, 1295], context: 'П-11', moving: true }
  const ctx = {
    targets: [swarmA, swarmC, k01],
    fields: [{ id: 'P-09', name: 'П-09', points: [[657, 395]] as XY[] }, { id: 'P-14', name: 'П-14', points: [SECTOR] }],
    base: [-160, 820] as XY,
    simNow: 0,
  }

  it('spec scenario: Рій A — warning, decide-by and primary RTB', () => {
    const a = assess(storm('thunderstorm'), ctx)
    const ia = a.impacts.find((i) => i.target.id === 'SW-A')!
    expect(ia.level).toBe('warning')
    expect(ia.etaMin).toBeCloseTo(18, 1)
    expect(ia.decideByMin!).toBeCloseTo(2, 1)
    expect(a.level).toBe('warning')
    const primary = a.actions.find((x) => x.primary)!
    expect(primary.kind).toBe('rtb')
    expect(primary.label).toBe('Повернути Рій A на базу')
    expect(a.actions.some((x) => x.kind === 'shelter' && x.targetId === 'SW-C')).toBe(true)
    expect(a.actions.some((x) => x.kind === 'stop' && x.targetId === 'K-01')).toBe(true)
    // the field with the airborne swarm is covered by RTB; others get a reschedule
    expect(a.actions.some((x) => x.kind === 'reschedule' && x.targetId === 'P-14')).toBe(false)
    expect(a.sectorWindow).not.toBeNull()
  })

  it('spec scenario: escalation to critical when the front is closer than return + 10', () => {
    const a = assess(storm('thunderstorm', undefined, 12), ctx)
    expect(a.impacts.find((i) => i.target.id === 'SW-A')!.level).toBe('critical')
    expect(a.level).toBe('critical')
  })

  it('levels order', () => {
    expect(levelRank('critical')).toBeGreaterThan(levelRank('warning'))
    expect(levelRank('warning')).toBeGreaterThan(levelRank('info'))
    expect(levelRank('info')).toBeGreaterThan(levelRank('none'))
  })
})
