/** Local planar metres (see lib/geo: x → east, y → north). */
export type XY = [number, number]

export type StormType = 'thunderstorm' | 'squall' | 'windstorm' | 'hurricane' | 'tornado'
export type EF = 0 | 1 | 2 | 3 | 4 | 5

/**
 * A polygon in the storm frame: u — across the motion (right +), v — along the motion
 * (forward +), metres from the storm centre. Holes use the even-odd rule.
 */
export interface Poly {
  outer: XY[]
  holes?: XY[][]
}
/** Union of polygons. */
export type Shape = Poly[]

/** 0 — weak, 1 — moderate, 2 — heavy, 3 — extreme (W4 scale). */
export type BandLevel = 0 | 1 | 2 | 3
export interface Band {
  level: BandLevel
  poly: Poly
}

export type PhenomenonKind = 'rain' | 'shower' | 'hail' | 'lightning' | 'gust' | 'snow' | 'sleet' | 'freezing_rain' | 'tornado'
export type PhenomenonSource = 'радар' | 'модель' | 'блискавки' | 'станції'
export interface Phenomenon {
  kind: PhenomenonKind
  /** 0..1 */
  prob: number
  value?: number
  unit?: string
  source: PhenomenonSource
}

export interface Strike {
  /** world metres */
  p: XY
  /** sim time, ms */
  t: number
}

export interface Storm {
  id: string
  type: StormType
  ef?: EF
  /** world metres */
  center: XY
  /** where it moves to: 0 = north, clockwise */
  headingDeg: number
  speedMs: number
  /** sim time, ms */
  bornAt: number
  lifeMin: number
  bands: Band[]
  /** hail core (W4: hatched) */
  hail?: Poly
  /** zone used for ETA and consequences */
  hazard: Shape
  /** gust front line in the storm frame */
  front?: XY[]
  /** tornado vortex position in the storm frame */
  vortex?: XY
  /** tornado damage corridor width, m */
  corridorM?: number
  /** hurricane eye radius, m */
  eyeM?: number
  phenomena: Phenomenon[]
  /** peak gusts in the hazard zone, m/s */
  windMs: number
  /** travelled path of the vortex (tornado) or centre, world metres */
  track: XY[]
  strikes: Strike[]
  /** given to hurricanes and windstorms: «УР-1 · Андрій» */
  name?: string
  /** recorded positions of the storm (vortex for a tornado) with the wind at that time */
  history?: TrackSample[]
  /** minutes between history samples (matches the forecast marker step) */
  historyStepMin?: number
}

export interface TrackSample {
  /** sim time, ms */
  t: number
  /** world metres */
  pos: XY
  windMs: number
}

export type AlertLevel = 'none' | 'info' | 'warning' | 'critical'

export interface HazardWindow {
  /** minutes from now */
  from: number
  to: number
}

export type ImpactKind = 'air' | 'rtb' | 'base' | 'ground'
export type ImpactStatus = 'conflict' | 'late' | 'ok' | 'unsheltered' | 'sheltered' | 'stop' | 'stopped'

/** An object the storm can hit, in plain data (no store refs), so the engine stays testable. */
export interface Target {
  id: string
  name: string
  kind: ImpactKind
  pos: XY
  /** short context line: «П-14 · у повітрі» */
  context: string
  fieldId?: string
  /** air: minutes of mission left */
  missionLeftMin?: number
  /** air / rtb: minutes to fly back to base */
  returnMin?: number
  /** ground: unit is moving or working */
  moving?: boolean
  /** base: the swarm is in the hangar */
  sheltered?: boolean
}

export interface Impact {
  target: Target
  window: HazardWindow
  etaMin: number
  level: AlertLevel
  status: ImpactStatus
  /** air: minutes left to give the order (ETA − return − margin) */
  decideByMin?: number
}

export type ActionKind = 'rtb' | 'pause' | 'shelter' | 'stop' | 'reschedule'
export interface Action {
  /** `${kind}:${targetId}` */
  id: string
  kind: ActionKind
  targetId: string
  label: string
  note: string
  /** minutes from now; undefined for plan-type actions */
  deadlineMin?: number
  /** the main action (accent button) */
  primary: boolean
  /** pre-ticked in the event detail */
  defaultOn: boolean
}

export interface NamedWindow {
  id: string
  name: string
  window: HazardWindow
}

export interface Assessment {
  stormId: string
  level: AlertLevel
  impacts: Impact[]
  actions: Action[]
  /** union over fields and base */
  sectorWindow: HazardWindow | null
  fieldWindows: NamedWindow[]
  baseWindow: HazardWindow | null
}
