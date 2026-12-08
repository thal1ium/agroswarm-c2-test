/**
 * What is happening at one point of the map (click popup): precipitation, hail core,
 * lightning, gust front, tornado corridor / vortex, hurricane eye / eyewall / spiral band,
 * strong wind. Pure.
 */
import { SIZE } from '../presets'
import type { PhenomenonKind, Storm, XY } from '../types'
import { dbzFromRate } from './fields'
import { dist, pointInPoly, pointInShape, toFrame } from './geometry'
import { inHazard, rainRateAt, windAt } from './storm'
import { STRIKES, counted } from '../text'

export type PointKind = 'precip' | 'hail' | 'lightning' | 'gust_front' | 'tornado_corridor' | 'vortex' | 'eye' | 'eyewall' | 'spiral' | 'strong_wind'

export interface PointPhenomenon {
  kind: PointKind
  /** icon key (W4 phenomenon) */
  icon: PhenomenonKind
  label: string
  value: string
}

const r0 = (v: number) => Math.round(v)

export function phenomenaAt(s: Storm, p: XY, simNow: number): PointPhenomenon[] {
  const out: PointPhenomenon[] = []
  const q = toFrame(s.center, s.headingDeg, p)
  const wind = windAt(s, p, simNow)

  // precipitation type and intensity (the model only has liquid rain)
  const rate = rainRateAt(s, p)
  if (rate > 0) {
    const heavy = rate >= 8
    out.push({ kind: 'precip', icon: heavy ? 'shower' : 'rain', label: heavy ? 'Злива' : 'Дощ', value: `${rate} мм/год · ${r0(dbzFromRate(rate))} dBZ` })
  }

  if (s.hail && pointInPoly(s.hail, q)) {
    const h = s.phenomena.find((x) => x.kind === 'hail')
    out.push({ kind: 'hail', icon: 'hail', label: 'Град', value: `ядро до ${h?.value ?? 2} см · ${r0((h?.prob ?? 0.5) * 100)}%` })
  }

  const strikes = s.strikes.filter((k) => dist(k.p, p) <= 2000).length
  if (strikes > 0) out.push({ kind: 'lightning', icon: 'lightning', label: 'Блискавки', value: `${counted(strikes, STRIKES)} за 10 хв у радіусі 2 км` })

  // gust front: inside the hazard zone but ahead of the moderate rain band
  if (s.front && (s.type === 'thunderstorm' || s.type === 'squall' || s.type === 'tornado') && pointInShape(s.hazard, q)) {
    const moderate = s.bands.filter((b) => b.level >= 1)
    if (!moderate.some((b) => pointInPoly(b.poly, q)) && q[1] > 0) {
      out.push({ kind: 'gust_front', icon: 'gust', label: 'Фронт шквалу', value: `пориви ${r0(wind)} м/с` })
    }
  }

  if (s.type === 'tornado' && s.vortex && s.corridorM !== undefined) {
    const toVortex = dist(q, s.vortex)
    const axis = Math.abs(q[0] - s.vortex[0])
    const behind = s.track.length > 1 ? dist(s.track[0], s.track[s.track.length - 1]) : 0
    const ahead = s.speedMs * 30 * 60
    const alongOk = q[1] <= s.vortex[1] + ahead && q[1] >= s.vortex[1] - behind
    if (alongOk && axis <= s.corridorM / 2 + SIZE.tornado.marginM / 2) {
      out.push({ kind: 'tornado_corridor', icon: 'tornado', label: `Коридор торнадо EF${s.ef ?? 0}`, value: `${(axis / 1000).toFixed(1)} км від осі` })
    }
    if (toVortex <= 1000) out.push({ kind: 'vortex', icon: 'tornado', label: 'Вихор поруч', value: `${r0(toVortex)} м · до ${r0(s.windMs)} м/с` })
  }

  if (s.type === 'hurricane') {
    const { eye } = SIZE.hurricane
    const d = Math.hypot(q[0], q[1])
    if (d < eye) out.push({ kind: 'eye', icon: 'gust', label: 'Око', value: `відносний штиль · ${r0(wind)} м/с` })
    else if (d < eye * 1.7) out.push({ kind: 'eyewall', icon: 'gust', label: 'Стіна ока', value: `пориви ${r0(wind)} м/с` })
    else if (s.bands.some((b) => b.level === 1 && pointInPoly(b.poly, q))) out.push({ kind: 'spiral', icon: 'shower', label: 'Спіральна смуга', value: `пориви ${r0(wind)} м/с` })
  }

  if (s.type === 'windstorm' && inHazard(s, p)) out.push({ kind: 'strong_wind', icon: 'gust', label: 'Сильний вітер', value: `пориви ${r0(wind)} м/с` })

  return out
}

/** The storm that matters at a point: the first one with phenomena there, else one whose hazard covers it. */
export function stormAtPoint(storms: Storm[], p: XY, simNow: number): { storm: Storm; items: PointPhenomenon[] } | null {
  for (const s of storms) {
    const items = phenomenaAt(s, p, simNow)
    if (items.length || inHazard(s, p)) return { storm: s, items }
  }
  return null
}
