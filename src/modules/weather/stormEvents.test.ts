import { describe, expect, it } from 'vitest'
import { countsText, stormEventText, tallyText } from './stormEvents'
import { createStorm } from './engine/storm'
import { makeRng } from './engine/geometry'

describe('storm event count text (W1 terms)', () => {
  it('conflicts and objects use the plural forms; zero parts are omitted', () => {
    expect(countsText(8, 1, 6)).toBe("зачіпає 8 об'єктів · 1 конфлікт · 6 під загрозою")
    expect(countsText(3, 2, 0)).toBe("зачіпає 3 об'єкти · 2 конфлікти")
    expect(countsText(21, 5, 0)).toBe("зачіпає 21 об'єкт · 5 конфліктів")
    expect(countsText(8, 0, 6)).toBe("зачіпає 8 об'єктів · 6 під загрозою")
    expect(countsText(2, 0, 0)).toBe("зачіпає 2 об'єкти")
    expect(countsText(0, 0, 0)).toBe('техніку не зачеплено')
  })

  it('«зараз: загрози немає» once a peaked storm has eased; tally after it passed', () => {
    const s = createStorm({ type: 'thunderstorm', fromDeg: 315, etaMin: 20, target: [1130, 850], simNow: 0, seq: 1, rng: makeRng(1) })
    const a = { stormId: s.id, level: 'none' as const, impacts: [], actions: [], sectorWindow: { from: 3, to: 9 }, fieldWindows: [{ id: 'P-14', name: 'П-14', window: { from: 3, to: 9 } }], baseWindow: null }
    const lbl = () => '12:00'
    expect(stormEventText(s, a, lbl, { peakRank: 2 })).toMatch(/· зараз: загрози немає$/)
    const tally = { stopped: new Set(['K-01', 'T-01']), damaged: new Set<string>(), lost: new Set(['D-A1']), hailBase: 'База-1' }
    expect(tallyText(tally)).toBe('зупинено 2 од. · втрачено 1 борт · град над База-1')
    expect(stormEventText(s, a, lbl, { peakRank: 2, passed: true, tally })).toMatch(/— шторм пройшов сектор · зупинено 2 од\. · втрачено 1 борт · град над База-1$/)
    expect(stormEventText(s, a, lbl, { passed: true })).toMatch(/шторм пройшов сектор · техніку не зачеплено$/)
    expect(stormEventText(s, a, lbl, { tally })).toMatch(/· вже: зупинено 2 од\./)
  })
})
