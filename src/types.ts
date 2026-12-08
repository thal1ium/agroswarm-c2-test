export type LngLat = [number, number]

export interface Field {
  id: string
  name: string
  crop: string
  polygon: LngLat[]
}

export interface NoFlyZone {
  id: string
  name: string
  center: LngLat
  radiusM: number
  bufferM: number
}

export interface Site {
  id: string
  name: string
  pos: LngLat
}

export type UnitKind = 'drone' | 'tractor' | 'combine'

export type UnitStatus =
  | 'working'
  | 'transit'
  | 'rtb'
  | 'idle'
  | 'charging'
  | 'ready'
  | 'paused'
  | 'hover'
  | 'offline'
  | 'maintenance'
  | 'unloading'
  | 'estop'

interface UnitCommon {
  id: string
  name: string
  status: UnitStatus
  pos: LngLat
  headingDeg: number
  speedKmh: number
  task: string
  fieldId?: string
  /** epoch ms of the last telemetry packet */
  lastSeen: number
  linkDbm: number
  /** route the unit follows while working / in transit */
  path?: LngLat[]
  pathDistM?: number
}

export interface Drone extends UnitCommon {
  kind: 'drone'
  swarmId: string
  batteryPct: number
  tankL: number
  tankCapL: number
  altM: number
}

export interface Tractor extends UnitCommon {
  kind: 'tractor'
  fuelPct: number
  implement: string
  operator: string
}

export interface Combine extends UnitCommon {
  kind: 'combine'
  fuelPct: number
  operator: string
  hopperT: number
  hopperCapT: number
  headerM: number
  yieldTHa: number
  moisturePct: number
  lossPct: number
  engineLoadPct: number
  rpm: number
  harvestedHaToday: number
  harvestedTToday: number
  fieldProgressPct: number
  yieldHistory: number[]
  serviceInH: number
}

export type Unit = Drone | Tractor | Combine

export type SwarmStatus = 'spraying' | 'paused' | 'hover' | 'rtb' | 'charging' | 'ready' | 'estop'

export interface SprayParams {
  fieldId: string
  product: string
  rateLHa: number
  concentrationPct: number
  droplet: 'fine' | 'medium' | 'coarse'
  altitudeM: number
  speedKmh: number
  swathM: number
  overlapPct: number
  headingDeg: number
  edgeBufferM: number
}

export interface SprayMission {
  id: string
  params: SprayParams
  /** drones flying this mission; lanes[i] belongs to droneIds[i] */
  droneIds: string[]
  /** one boustrophedon path per drone, in swarm.droneIds order */
  lanes: LngLat[][]
  laneLengthM: number[]
  areaHa: number
  startedAt: number
}

export interface Swarm {
  id: string
  name: string
  droneIds: string[]
  status: SwarmStatus
  formation: string
  mission?: SprayMission
}

export type Severity = 'critical' | 'warning' | 'info'
export type EventStatus = 'new' | 'ack' | 'resolved' | 'closed'

export interface OpsEvent {
  id: string
  ts: number
  severity: Severity
  source: string
  text: string
  fieldId?: string
  status: EventStatus
  detail?: string
  assignee?: string
  /** event category contributed by a module (e.g. 'weather'); core events leave it unset */
  kind?: string
  /** id of the module object the event refers to (e.g. a storm id) */
  ref?: string
}

export interface Weather {
  windMs: number
  windDirDeg: number
  gustMs: number
  tempC: number
  humidityPct: number
  rainNext3hMm: number
}

export type Selection = { type: 'swarm'; id: string } | { type: 'unit'; id: string } | null
