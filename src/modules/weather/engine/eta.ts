/**
 * ETA of a storm's hazard zone to a point.
 *
 * The storm is a rigid shape moving at constant speed, so in the storm frame a fixed
 * point slides backwards along the line u = const. The hazard window is read straight
 * off the intervals where that line is inside the shape: exact, and cheap enough to run
 * for every object on every tick.
 */
import { HORIZON_MIN } from '../presets'
import type { HazardWindow, Storm, XY } from '../types'
import { intervalsAt, toFrame } from './geometry'
import { lifeLeftMin } from './storm'

export interface EtaOpts {
  /** sim time, ms: caps the window at the end of the storm's life */
  simNow?: number
  horizonMin?: number
}

/**
 * Minutes until the point enters the hazard zone (`from`) and leaves it for good (`to`).
 * `from` is 0 when the point is already inside. Gaps inside the passage (a hurricane's
 * eye) stay inside the window. Returns null if the zone misses the point within the horizon.
 */
export function etaToPoint(storm: Storm, p: XY, opts: EtaOpts = {}): HazardWindow | null {
  const horizon = opts.horizonMin ?? HORIZON_MIN
  const [u, v0] = toFrame(storm.center, storm.headingDeg, p)
  const perMin = storm.speedMs * 60
  // intervals still ahead of the point (the point moves towards −v)
  const ahead = intervalsAt(storm.hazard, u).filter(([a]) => a <= v0)
  if (!ahead.length || perMin <= 0) return null
  const first = ahead[ahead.length - 1]
  const last = ahead[0]
  const from = v0 <= first[1] ? 0 : (v0 - first[1]) / perMin
  let to = (v0 - last[0]) / perMin
  if (from > horizon) return null
  if (opts.simNow !== undefined) {
    const left = lifeLeftMin(storm, opts.simNow)
    if (from >= left) return null
    to = Math.min(to, left)
  }
  return { from, to }
}

/** Union window over several points (a field's corners and centre). */
export function etaToPoints(storm: Storm, pts: XY[], opts: EtaOpts = {}): HazardWindow | null {
  let out: HazardWindow | null = null
  for (const p of pts) {
    const w = etaToPoint(storm, p, opts)
    if (!w) continue
    out = out ? { from: Math.min(out.from, w.from), to: Math.max(out.to, w.to) } : { ...w }
  }
  return out
}

export function unionWindows(ws: (HazardWindow | null)[]): HazardWindow | null {
  let out: HazardWindow | null = null
  for (const w of ws) {
    if (!w) continue
    out = out ? { from: Math.min(out.from, w.from), to: Math.max(out.to, w.to) } : { ...w }
  }
  return out
}
