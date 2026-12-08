/**
 * Colour scales of the weather map mode (W5 operational, W5b classic).
 * Operational: the app's cold sequential gamut, no accent lime and no amber/red signal
 * colours; precipitation is quantised to the 4 W4 steps. Classic: the familiar
 * meteorological rainbow, continuous.
 */
import type { FieldKind } from '../engine/fields'
import { BAND_COLORS, BAND_OPACITY } from '../presets'
import type { PaletteId } from '../store'

/** value, colour, alpha (default `FIELD_ALPHA`) */
type Stop = [number, string, number?]

export interface Ramp {
  title: string
  unit: string
  source: string
  stops: Stop[]
  /** hard steps between stops (operational dBZ) instead of interpolation */
  stepped?: boolean
  /** legend: one swatch per stop with these labels */
  ticks: string[]
}

/** Opacity of the continuous fields, so fields, NFZ and units stay visible on top. */
const FIELD_ALPHA = 0.8

const DBZ_STEPS = [18.2, 32.6, 42.3, 50.2] // = 0.5 / 4 / 16 / 50 mm/h (Marshall–Palmer)

export const RAMPS: Record<FieldKind, Record<PaletteId, Ramp>> = {
  dbz: {
    operational: {
      title: 'Опади, мм/год', unit: 'dBZ', source: 'радар', stepped: true,
      stops: DBZ_STEPS.map((v, i) => [v, BAND_COLORS[i], BAND_OPACITY[i]] as Stop),
      ticks: ['0.5', '4', '16', '50+'],
    },
    classic: {
      title: 'Опади, dBZ', unit: 'dBZ', source: 'радар',
      stops: [[10, '#2B7BD8', 0], [18, '#2B7BD8', 0.75], [25, '#14C6C6', 0.8], [32, '#2FB34A', 0.82], [40, '#F2D43A', 0.85], [47, '#F08A24', 0.88], [53, '#E0412E', 0.9], [62, '#C02CC8', 0.92]],
      ticks: ['10', '18', '25', '32', '40', '47', '53', '62+'],
    },
  },
  wind: {
    operational: {
      title: 'Вітер, м/с · пориви', unit: 'м/с', source: 'модель',
      stops: [[0, '#253039'], [5, '#2B4560'], [10, '#2E6A80'], [17, '#3F96AE'], [25, '#7FBFD6'], [33, '#C5B8F2']],
      ticks: ['0', '5', '10', '17', '25', '33+'],
    },
    classic: {
      title: 'Вітер, м/с · пориви', unit: 'м/с', source: 'модель',
      stops: [[0, '#3D4FA0'], [5, '#3C8F5A'], [10, '#9DBB3A'], [17, '#E0B63A'], [25, '#D9583B'], [33, '#B04AD8']],
      ticks: ['0', '5', '10', '17', '25', '33+'],
    },
  },
  cape: {
    operational: {
      title: 'CAPE, Дж/кг · енергія для гроз', unit: 'Дж/кг', source: 'модель',
      stops: [[0, '#253039'], [500, '#2B4560'], [1000, '#2E6A80'], [2000, '#3F96AE'], [3000, '#7FBFD6'], [4000, '#C5B8F2']],
      ticks: ['0', '500', '1000', '2000', '3000', '4000+'],
    },
    classic: {
      title: 'CAPE, Дж/кг · енергія для гроз', unit: 'Дж/кг', source: 'модель',
      stops: [[0, '#2C3550'], [500, '#3D4FA0'], [1000, '#3C8F5A'], [2000, '#9DBB3A'], [3000, '#E0B63A'], [4000, '#D9583B']],
      ticks: ['0', '500', '1000', '2000', '3000', '4000+'],
    },
  },
  temp: {
    operational: {
      title: 'Температура, °C', unit: '°C', source: 'модель',
      stops: [[-10, '#1F2940'], [0, '#2B4560'], [6, '#2E6A80'], [12, '#3F96AE'], [18, '#7FBFD6'], [26, '#C9DCE8']],
      ticks: ['−10', '0', '6', '12', '18', '26+'],
    },
    classic: {
      title: 'Температура, °C', unit: '°C', source: 'модель',
      stops: [[-10, '#3D4FA0'], [0, '#3C8FB0'], [6, '#3C8F5A'], [12, '#9DBB3A'], [18, '#E0B63A'], [26, '#D9583B']],
      ticks: ['−10', '0', '6', '12', '18', '26+'],
    },
  },
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

/** RGBA (0–255) of a value on a ramp. Below the first stop of a stepped ramp is transparent. */
export function rampColor(r: Ramp, v: number): [number, number, number, number] {
  const s = r.stops
  const alpha = (st: Stop) => Math.round((st[2] ?? FIELD_ALPHA) * 255)
  if (r.stepped) {
    let k = -1
    for (let i = 0; i < s.length; i++) if (v >= s[i][0]) k = i
    if (k < 0) return [0, 0, 0, 0]
    return [...hex(s[k][1]), alpha(s[k])]
  }
  if (v <= s[0][0]) return [...hex(s[0][1]), alpha(s[0])]
  for (let i = 1; i < s.length; i++) {
    if (v <= s[i][0]) {
      const t = (v - s[i - 1][0]) / (s[i][0] - s[i - 1][0])
      const a = hex(s[i - 1][1])
      const b = hex(s[i][1])
      const aa = alpha(s[i - 1])
      const ba = alpha(s[i])
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, aa + (ba - aa) * t].map(Math.round) as [number, number, number, number]
    }
  }
  const last = s[s.length - 1]
  return [...hex(last[1]), alpha(last)]
}

/** 512-entry lookup table over the ramp's range, for painting a grid fast. */
export function rampLut(r: Ramp): { lut: Uint8ClampedArray; min: number; max: number } {
  const min = r.stops[0][0] - (r.stepped ? 1 : 0)
  const last = r.stops[r.stops.length - 1][0]
  const max = last + (last - min) * 0.15
  const lut = new Uint8ClampedArray(512 * 4)
  for (let i = 0; i < 512; i++) lut.set(rampColor(r, min + ((max - min) * i) / 511), i * 4)
  return { lut, min, max }
}

/** Swatch colour of each legend tick (solid, as on the legend bar). */
export const tickColors = (r: Ramp) => r.stops.map((s) => s[1])

// ── storm categories ─────────────────────────────────────────

export const CATEGORY_COLORS: Record<PaletteId, string[]> = {
  operational: ['#4F5866', '#5F6E86', '#7B87AA', '#9B8BD6', '#B9A2F2', '#E0D4FF'],
  classic: ['#8E97A5', '#F6D743', '#F39C2B', '#E8433F', '#B04AD8', '#FF6FD8'],
}

/** Dark or light label on a category marker, by the marker's luminance. */
export function categoryInk(color: string): string {
  const [r, g, b] = hex(color)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? '#171B21' : '#F0F2F5'
}
