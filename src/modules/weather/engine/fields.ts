/**
 * Scalar and vector weather fields for the map mode (design §11.1). Pure samplers over
 * the storm list plus a calm background, so the fields exist even without storms.
 */
import { BAND_RATE_MMH, SIZE } from '../presets'
import type { Poly, Storm, XY } from '../types'
import { basis, pointInPoly, shapeBounds, toFrame } from './geometry'
import { intensity, windAt } from './storm'

export type FieldKind = 'dbz' | 'wind' | 'cape' | 'temp'

/** Background weather the fields start from (the core's top-bar values). */
export interface Background {
  windMs: number
  /** meteorological: where the wind blows FROM */
  windDirDeg: number
  tempC: number
}

const RAD = Math.PI / 180

// ── precipitation ─────────────────────────────────────────────

/** Marshall–Palmer: Z = 200·R^1.6, dBZ = 10·log10(Z); 0 below 0.1 mm/h. */
export function dbzFromRate(r: number): number {
  if (!(r >= 0.1)) return 0
  return 10 * Math.log10(200 * r ** 1.6)
}

interface Box {
  minU: number
  maxU: number
  minV: number
  maxV: number
}
/** Storm-frame box around everything the storm draws, with a margin (cached). */
const boxes = new WeakMap<Storm, Box>()
function boxOf(s: Storm): Box {
  let b = boxes.get(s)
  if (!b) {
    const all = shapeBounds([...s.bands.map((x) => x.poly), ...s.hazard])
    const mu = (all.maxU - all.minU) * 0.35
    const mv = (all.maxV - all.minV) * 0.35
    b = { minU: all.minU - mu, maxU: all.maxU + mu, minV: all.minV - mv, maxV: all.maxV + mv }
    boxes.set(s, b)
  }
  return b
}
const inBox = (b: Box, q: XY) => q[0] >= b.minU && q[0] <= b.maxU && q[1] >= b.minV && q[1] <= b.maxV

/** Bands sorted heaviest first, each with its own box, so a lookup can stop at the first hit. */
const sortedBands = new WeakMap<Storm, { level: number; poly: Poly; box: Box }[]>()
function bandsOf(s: Storm) {
  let list = sortedBands.get(s)
  if (!list) {
    list = s.bands
      .map((b) => {
        const bb = shapeBounds([b.poly])
        return { level: b.level, poly: b.poly, box: { minU: bb.minU, maxU: bb.maxU, minV: bb.minV, maxV: bb.maxV } }
      })
      .sort((a, b) => b.level - a.level)
    sortedBands.set(s, list)
  }
  return list
}

/** Rain rate at a world point from all storms (the heaviest wins), mm/h. */
export function rainRate(p: XY, storms: Storm[]): number {
  let best = 0
  for (const s of storms) {
    const q = toFrame(s.center, s.headingDeg, p)
    if (!inBox(boxOf(s), q)) continue
    for (const b of bandsOf(s)) {
      if (BAND_RATE_MMH[b.level] <= best) break
      if (inBox(b.box, q) && pointInPoly(b.poly, q)) {
        best = BAND_RATE_MMH[b.level]
        break
      }
    }
  }
  return best
}

export const sampleDbz = (p: XY, storms: Storm[]) => dbzFromRate(rainRate(p, storms))

// ── wind ──────────────────────────────────────────────────────

const norm = (x: number, y: number): XY => {
  const l = Math.hypot(x, y) || 1
  return [x / l, y / l]
}

/** Counter-clockwise swirl (northern hemisphere) with inflow towards `c`. */
function cyclonic(p: XY, c: XY, inflow = 0.35): XY {
  const dx = p[0] - c[0]
  const dy = p[1] - c[1]
  const [tx, ty] = norm(-dy, dx) // CCW tangent in a y-north frame
  const [rx, ry] = norm(-dx, -dy) // towards the centre
  return norm(tx + rx * inflow, ty + ry * inflow)
}

/**
 * Wind vector at a point, m/s: u → east, v → north (the direction the air moves).
 * Background flow + storm circulation: CCW with inflow around a hurricane / tornado,
 * along the motion for a windstorm, outflow ahead of a squall or thunderstorm.
 */
export function windVector(p: XY, simNow: number, storms: Storm[], bg: Background): XY {
  const to = (bg.windDirDeg + 180) * RAD
  let u = bg.windMs * Math.sin(to)
  let v = bg.windMs * Math.cos(to)
  for (const s of storms) {
    const q = toFrame(s.center, s.headingDeg, p)
    if (!inBox(boxOf(s), q)) continue
    const w = windAt(s, p, simNow)
    if (w <= 0) continue
    const { f } = basis(s.headingDeg)
    let d: XY
    switch (s.type) {
      case 'hurricane':
        d = cyclonic(p, s.center)
        break
      case 'windstorm':
        d = f
        break
      case 'tornado': {
        if (s.vortex && s.corridorM !== undefined && Math.hypot(q[0] - s.vortex[0], q[1] - s.vortex[1]) <= s.corridorM / 2 + SIZE.tornado.marginM) {
          const { r } = basis(s.headingDeg)
          const vc: XY = [s.center[0] + s.vortex[0] * r[0] + s.vortex[1] * f[0], s.center[1] + s.vortex[0] * r[1] + s.vortex[1] * f[1]]
          d = cyclonic(p, vc, 0.2)
          break
        }
        d = outflow(p, s, f)
        break
      }
      default:
        d = outflow(p, s, f)
    }
    u += d[0] * w
    v += d[1] * w
  }
  return [u, v]
}

function outflow(p: XY, s: Storm, f: XY): XY {
  const [rx, ry] = norm(p[0] - s.center[0], p[1] - s.center[1])
  return norm(f[0] * 0.75 + rx * 0.45, f[1] * 0.75 + ry * 0.45)
}

export const windSpeed = (p: XY, simNow: number, storms: Storm[], bg: Background) => Math.hypot(...windVector(p, simNow, storms, bg))

// ── CAPE and temperature ──────────────────────────────────────

/** Smooth deterministic noise in −1..1 (x, y in km). */
export function smoothNoise(x: number, y: number, seed = 0): number {
  const a = Math.sin(x * 0.071 + seed) * Math.cos(y * 0.053 - seed * 1.3)
  const b = Math.sin((x + y) * 0.037 + seed * 2.1)
  const c = Math.cos((x - y) * 0.091 + seed * 0.7)
  // a finer octave (~10 km) so the field still varies at sector zoom
  const d = Math.sin(x * 0.61 + y * 0.37 + seed * 1.9) * Math.cos(y * 0.53 - x * 0.22 + seed)
  return (a + 0.6 * b + 0.4 * c + 0.45 * d) / 2.45
}

const CONVECTIVE = new Set(['thunderstorm', 'squall', 'tornado'])

/** Convective available potential energy, J/kg. */
export function sampleCape(p: XY, simNow: number, storms: Storm[]): number {
  let cape = Math.max(200, Math.min(1500, 850 + 650 * smoothNoise(p[0] / 1000, p[1] / 1000, 1.7)))
  let eyeCap = Infinity
  for (const s of storms) {
    const k = intensity(s, simNow)
    if (CONVECTIVE.has(s.type)) {
      const sz = s.type === 'tornado' ? SIZE.tornado : s.type === 'squall' ? { ru: SIZE.squall.ru, rv: SIZE.squall.rv * 3 } : SIZE.thunderstorm
      const [u, v] = toFrame(s.center, s.headingDeg, p)
      const r2 = (u / (sz.ru * 1.6)) ** 2 + (v / (sz.rv * 1.6)) ** 2
      if (r2 < 9) cape += 2800 * k * Math.exp(-r2)
    } else if (s.type === 'hurricane') {
      const { eye } = SIZE.hurricane
      const d = Math.hypot(p[0] - s.center[0], p[1] - s.center[1])
      if (d < eye) eyeCap = Math.min(eyeCap, 100 + 300 * (d / eye) ** 2)
      else cape += 1800 * k * Math.exp(-(((d - 50_000) / 25_000) ** 2))
    }
  }
  return Math.min(cape, eyeCap)
}

/** Air temperature, °C: background + gentle north-south gradient + noise, cooled under rain. */
export function sampleTemp(p: XY, storms: Storm[], bg: Background): number {
  return tempWithRain(p, bg, rainRate(p, storms))
}

/** Temperature given the rain rate at the point (5–8 °C cooler under storm rain). */
function tempWithRain(p: XY, bg: Background, rateMmH: number): number {
  const base = bg.tempC - (p[1] / 1000) * 0.03 + 2.5 * smoothNoise(p[0] / 1000, p[1] / 1000, 4.2)
  return base - (rateMmH > 0.3 ? 4 + 3 * Math.min(1, rateMmH / 30) : 0)
}

export function sample(kind: FieldKind, p: XY, simNow: number, storms: Storm[], bg: Background): number {
  switch (kind) {
    case 'dbz':
      return sampleDbz(p, storms)
    case 'wind':
      return windSpeed(p, simNow, storms, bg)
    case 'cape':
      return sampleCape(p, simNow, storms)
    case 'temp':
      return sampleTemp(p, storms, bg)
  }
}

// ── grids ─────────────────────────────────────────────────────

/** 3×3 box blur, `passes` times (in place). */
function blur(a: Float32Array, cols: number, rows: number, passes = 2) {
  const tmp = new Float32Array(a.length)
  for (let k = 0; k < passes; k++) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let s = 0
        let n = 0
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj
          if (jj < 0 || jj >= rows) continue
          for (let di = -1; di <= 1; di++) {
            const ii = i + di
            if (ii < 0 || ii >= cols) continue
            s += a[jj * cols + ii]
            n++
          }
        }
        tmp[j * cols + i] = s / n
      }
    }
    a.set(tmp)
  }
}

/**
 * Samples a field on a cols×rows grid (row-major, row 0 = north edge). For dBZ the rain
 * rate is smoothed first, so band edges become continuous gradients for the classic
 * palette; the operational palette quantises the result again.
 */
export function fieldGrid(
  kind: FieldKind,
  cols: number,
  rows: number,
  at: (i: number, j: number) => XY,
  simNow: number,
  storms: Storm[],
  bg: Background,
): Float32Array {
  const out = new Float32Array(cols * rows)
  if (kind === 'wind' || kind === 'cape') {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out[j * cols + i] = sample(kind, at(i, j), simNow, storms, bg)
    return out
  }
  // rain drives dBZ and the cooling: polygon lookups are the expensive part, so sample
  // them at half resolution, upsample bilinearly and smooth
  const rate = storms.length ? rainGrid(cols, rows, at, storms) : new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      out[k] = kind === 'dbz' ? dbzFromRate(rate[k]) : tempWithRain(at(i, j), bg, rate[k])
    }
  }
  return out
}

function rainGrid(cols: number, rows: number, at: (i: number, j: number) => XY, storms: Storm[]): Float32Array {
  const cc = Math.ceil(cols / 2) + 1
  const cr = Math.ceil(rows / 2) + 1
  const coarse = new Float32Array(cc * cr)
  for (let j = 0; j < cr; j++) for (let i = 0; i < cc; i++) coarse[j * cc + i] = rainRate(at(i * 2, j * 2), storms)
  const out = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    const fj = j / 2
    const j0 = Math.min(cr - 2, Math.floor(fj))
    const ty = fj - j0
    for (let i = 0; i < cols; i++) {
      const fi = i / 2
      const i0 = Math.min(cc - 2, Math.floor(fi))
      const tx = fi - i0
      const a = coarse[j0 * cc + i0] * (1 - tx) + coarse[j0 * cc + i0 + 1] * tx
      const b = coarse[(j0 + 1) * cc + i0] * (1 - tx) + coarse[(j0 + 1) * cc + i0 + 1] * tx
      out[j * cols + i] = a * (1 - ty) + b * ty
    }
  }
  blur(out, cols, rows, 2)
  return out
}

/** Wind vectors on a grid: [u0, v0, u1, v1, …]. */
export function windGrid(cols: number, rows: number, at: (i: number, j: number) => XY, simNow: number, storms: Storm[], bg: Background): Float32Array {
  const out = new Float32Array(cols * rows * 2)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [u, v] = windVector(at(i, j), simNow, storms, bg)
      out[(j * cols + i) * 2] = u
      out[(j * cols + i) * 2 + 1] = v
    }
  }
  return out
}
