import type { EF, PhenomenonKind, StormType } from './types'

type Range = readonly [number, number]

export interface Preset {
  prefix: string
  /** short: chip, generator */
  short: string
  /** full: alert panel title */
  title: string
  /** lowercase for running text: «Зупинка · гроза» */
  noun: string
  /** km/h */
  speedKmh: Range
  /** gusts, m/s */
  windMs: Range
  /** minutes the storm keeps living after its hazard zone has passed the sector */
  lifeExtraMin: Range
}

export const PRESETS: Record<StormType, Preset> = {
  thunderstorm: {
    prefix: 'ГР', short: 'Гроза, град', title: 'Гроза з градом і шквалом', noun: 'гроза',
    speedKmh: [35, 50], windMs: [18, 25], lifeExtraMin: [15, 30],
  },
  squall: {
    prefix: 'ШК', short: 'Шквал', title: 'Шквальна лінія', noun: 'шквальна лінія',
    speedKmh: [55, 75], windMs: [20, 28], lifeExtraMin: [10, 20],
  },
  windstorm: {
    prefix: 'БР', short: 'Буревій', title: 'Буревій', noun: 'буревій',
    speedKmh: [30, 50], windMs: [24.5, 32.6], lifeExtraMin: [20, 40],
  },
  hurricane: {
    prefix: 'УР', short: 'Ураган', title: 'Ураган', noun: 'ураган',
    speedKmh: [20, 30], windMs: [45, 60], lifeExtraMin: [60, 120],
  },
  tornado: {
    prefix: 'ТР', short: 'Торнадо', title: 'Торнадо', noun: 'торнадо',
    speedKmh: [40, 60], windMs: [29, 38], lifeExtraMin: [10, 20],
  },
}

/** Storm sizes, metres (u — across the motion, v — along it). */
export const SIZE = {
  thunderstorm: { ru: 10_000, rv: 6_000, frontAheadM: 1_500 },
  squall: { ru: 20_000, rv: 2_500, frontAheadM: 2_000 },
  windstorm: { ru: 35_000, rv: 25_000 },
  hurricane: { r: 120_000, eye: 20_000, hazardR: 90_000 },
  tornado: { ru: 6_000, rv: 4_000, frontAheadM: 1_500, marginM: 1_000 },
} as const

/** EF scale gusts, m/s. */
export const EF_WIND: Record<EF, Range> = {
  0: [29, 38],
  1: [38, 49],
  2: [50, 60],
  3: [61, 74],
  4: [74, 89],
  5: [90, 105],
}

/** Damage corridor width by EF, metres. */
export const EF_CORRIDOR_M: Record<EF, number> = { 0: 50, 1: 100, 2: 200, 3: 400, 4: 800, 5: 1200 }

/** Rain rate represented by each radar band, mm/h (W4). */
export const BAND_RATE_MMH = [2, 8, 30, 60] as const
export const BAND_COLORS = ['#3E7CB8', '#4B9BE0', '#8FC6F5', '#C3A6F7'] as const
export const BAND_OPACITY = [0.45, 0.6, 0.8, 1] as const

/** Profile thresholds (design §5). */
export const MARGIN_MIN = 10
export const RTB_SPEED_MS = 10 // 36 km/h
export const HORIZON_MIN = 180
export const NEAR_MIN = 60
export const DAMAGE_WIND_MS = 33
export const BASE_WIND_MS = 20

export const PHENOMENON_LABEL: Record<PhenomenonKind, string> = {
  rain: 'Дощ',
  shower: 'Злива',
  hail: 'Град',
  lightning: 'Гроза',
  gust: 'Шквал',
  snow: 'Сніг',
  sleet: 'Мокрий сніг',
  freezing_rain: 'Крижаний дощ',
  tornado: 'Торнадо',
}

export function stormShort(type: StormType, ef?: EF): string {
  return type === 'tornado' ? `Торнадо EF${ef ?? 0}` : PRESETS[type].short
}
export function stormTitle(type: StormType, ef?: EF): string {
  return type === 'tornado' ? `Торнадо EF${ef ?? 0}` : PRESETS[type].title
}
export function stormNoun(type: StormType, ef?: EF): string {
  return type === 'tornado' ? `торнадо EF${ef ?? 0}` : PRESETS[type].noun
}

export const STORM_TYPES: StormType[] = ['thunderstorm', 'squall', 'windstorm', 'hurricane', 'tornado']

/** Approach directions: where the storm comes FROM (compass deg). */
export const APPROACH = [
  { id: 'NW', label: 'ПнЗх', deg: 315 },
  { id: 'N', label: 'Пн', deg: 0 },
  { id: 'NE', label: 'ПнСх', deg: 45 },
  { id: 'W', label: 'Зх', deg: 270 },
  { id: 'random', label: 'Випадково', deg: -1 },
  { id: 'E', label: 'Сх', deg: 90 },
  { id: 'SW', label: 'ПдЗх', deg: 225 },
  { id: 'S', label: 'Пд', deg: 180 },
  { id: 'SE', label: 'ПдСх', deg: 135 },
] as const
