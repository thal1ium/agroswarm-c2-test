/**
 * Where storms come from. The simulator generates them on demand and moves them with
 * the sim clock; a real feed (Tomorrow.io, a radar nowcast…) would implement the same
 * interface by refreshing `storms` from its API in `tick`. Not implemented in this change.
 */
import { createStorm, stepStorm } from './engine/storm'
import { seedHistory } from './engine/track'
import { makeRng, type Rng } from './engine/geometry'
import type { EF, Storm, StormType, XY } from './types'

export interface StormRequest {
  type: StormType
  ef?: EF
  /** compass direction the storm comes from; −1 = random */
  fromDeg: number
  /** minutes until the hazard front reaches the sector centre */
  etaMin: number
}

export interface WeatherProvider {
  readonly kind: 'sim' | 'api'
  /** advance (sim) or refresh (api) the storm list by dt simulated seconds */
  tick(storms: Storm[], dtS: number, simNow: number): void
  /** simulator only: create a storm on demand */
  generate?(req: StormRequest, at: { target: XY; simNow: number; seq: number }): Storm
}

export class SimProvider implements WeatherProvider {
  readonly kind = 'sim' as const
  private rng: Rng

  constructor(seed = Date.now()) {
    this.rng = makeRng(seed)
  }

  tick(storms: Storm[], dtS: number, simNow: number) {
    for (const s of storms) stepStorm(s, dtS, simNow, this.rng)
  }

  generate(req: StormRequest, at: { target: XY; simNow: number; seq: number }): Storm {
    const s = createStorm({ ...req, ...at, rng: this.rng })
    seedHistory(s, at.simNow)
    return s
  }
}
