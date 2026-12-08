import { fromLocal, generateSwaths, lanesFromSwaths, pathLength, pointAlong } from '@/lib/geo'
import { DRONE_TANK_L, planSpray } from '@/lib/mission'
import type { Combine, Drone, LngLat, SprayParams, Swarm, Tractor, Unit } from '@/types'
import { BASE, FIELDS, NO_FLY_ZONES, fieldById } from './sector'

const now = Date.now()
const field = (id: string) => fieldById(id)!

function placeOnPath(path: LngLat[], share: number) {
  const dist = pathLength(path) * share
  const { pos, headingDeg } = pointAlong(path, dist)
  return { path, pathDistM: dist, pos, headingDeg }
}

function drone(id: string, swarmId: string, over: Partial<Drone>): Drone {
  return {
    kind: 'drone',
    id,
    name: id,
    swarmId,
    status: 'ready',
    pos: BASE.pos,
    headingDeg: 0,
    speedKmh: 0,
    task: 'Очікування',
    lastSeen: now,
    linkDbm: -60,
    batteryPct: 100,
    tankL: 0,
    tankCapL: DRONE_TANK_L,
    altM: 0,
    ...over,
  }
}

// ── Swarm A: spraying П-14, 62 % done ──────────────────────────
export const SWARM_A_PARAMS: SprayParams = {
  fieldId: 'P-14',
  product: 'Фунгіцид · бакова суміш №1',
  rateLHa: 12,
  concentrationPct: 1.5,
  droplet: 'medium',
  altitudeM: 4.5,
  speedKmh: 18,
  swathM: 7,
  overlapPct: 10,
  headingDeg: 92,
  edgeBufferM: 5,
}
const planA = planSpray(field('P-14'), SWARM_A_PARAMS, 6, NO_FLY_ZONES)
const swarmADrones = ['D-A1', 'D-A2', 'D-A3', 'D-A4', 'D-A5', 'D-A6'].map((id, i) => {
  const lane = planA.lanes[i]
  const at = placeOnPath(lane, 0.6 + (i % 3) * 0.02)
  return drone(id, 'SW-A', {
    status: 'working',
    task: 'Обприскування · П-14',
    fieldId: 'P-14',
    ...at,
    speedKmh: 18,
    altM: 4.5,
    batteryPct: [71, 68, 66, 34, 63, 70][i],
    tankL: [19, 18, 16, 37, 16, 18][i],
    linkDbm: [-58, -61, -63, -60, -66, -72][i],
  })
})

// ── Swarm B: returning to base from П-11 ───────────────────────
const swarmBDrones = ['D-B1', 'D-B2', 'D-B3', 'D-B4'].map((id, i) =>
  drone(id, 'SW-B', {
    status: 'rtb',
    task: 'Повернення на базу',
    pos: fromLocal(1250 + (i % 2) * 30, 1000 + Math.floor(i / 2) * 30),
    speedKmh: 36,
    altM: 15,
    batteryPct: [22, 31, 23, 29][i],
    tankL: 0,
    linkDbm: -70,
  }),
)

// ── Swarm C: charging at base ──────────────────────────────────
const swarmCDrones = ['D-C1', 'D-C2', 'D-C3', 'D-C4', 'D-C5', 'D-C6'].map((id, i) =>
  drone(id, 'SW-C', {
    status: 'charging',
    task: 'Заряджання',
    pos: fromLocal(-175 + (i % 3) * 14, 805 + Math.floor(i / 3) * 14),
    batteryPct: [98, 97, 99, 96, 88, 97][i],
    linkDbm: -48,
  }),
)

// ── Ground vehicles ────────────────────────────────────────────
const t01Path = lanesFromSwaths(generateSwaths(field('P-09').polygon, 12, 0, 6), 1)[0]
const k01Path = lanesFromSwaths(generateSwaths(field('P-11').polygon, 8.6, 90, 4), 1)[0]
const k02Path = lanesFromSwaths(generateSwaths(field('P-12').polygon, 8.6, 90, 4), 1)[0]
const t02Path: LngLat[] = [fromLocal(1340, 380), fromLocal(1200, 790), fromLocal(-120, 820), fromLocal(1200, 790), fromLocal(1340, 380)]

const tractors: Tractor[] = [
  {
    kind: 'tractor', id: 'T-01', name: 'Т-01', status: 'working', task: 'Культивація · П-09', fieldId: 'P-09',
    ...placeOnPath(t01Path, 0.4), speedKmh: 7.2, lastSeen: now, linkDbm: -64, fuelPct: 64, implement: 'Культиватор 8 м', operator: 'автопілот',
  },
  {
    kind: 'tractor', id: 'T-02', name: 'Т-02', status: 'transit', task: 'Транспорт зерна',
    ...placeOnPath(t02Path, 0.15), speedKmh: 18.5, lastSeen: now, linkDbm: -67, fuelPct: 41, implement: 'Перевантажувач 20 т', operator: 'С. Бойко',
  },
  {
    kind: 'tractor', id: 'T-03', name: 'Т-03', status: 'idle', task: 'Заправник · точка дозаправки',
    pos: fromLocal(660, 790), headingDeg: 90, speedKmh: 0, lastSeen: now, linkDbm: -55, fuelPct: 88, implement: 'Мобільна станція 2 000 л', operator: 'А. Гнатюк',
  },
  {
    kind: 'tractor', id: 'T-04', name: 'Т-04', status: 'offline', task: "Немає зв'язку", fieldId: 'P-12',
    pos: fromLocal(1180, 560), headingDeg: 88, speedKmh: 16.4, lastSeen: now - 6 * 60_000 - 9_000, linkDbm: -91, fuelPct: 57, implement: 'Причіп 12 т', operator: 'В. Мельник',
  },
]

function combine(over: Partial<Combine> & Pick<Combine, 'id' | 'name' | 'status' | 'task' | 'pos'>): Combine {
  return {
    kind: 'combine', headingDeg: 90, speedKmh: 0, lastSeen: now, linkDbm: -62, fuelPct: 52, operator: '—',
    hopperT: 0, hopperCapT: 11, headerM: 9.1, yieldTHa: 0, moisturePct: 0, lossPct: 0, engineLoadPct: 0, rpm: 0,
    harvestedHaToday: 0, harvestedTToday: 0, fieldProgressPct: 0, yieldHistory: [], serviceInH: 120,
    ...over,
  }
}

const combines: Combine[] = [
  combine({
    id: 'K-01', name: 'К-01', status: 'working', task: 'Збирання · П-11', fieldId: 'P-11', ...placeOnPath(k01Path, 0.55),
    speedKmh: 6.2, operator: 'О. Коваль', hopperT: 8.1, yieldTHa: 6.1, moisturePct: 13.8, lossPct: 0.6, engineLoadPct: 78, rpm: 1980,
    harvestedHaToday: 26.4, harvestedTToday: 158.7, fieldProgressPct: 55, serviceInH: 42,
    yieldHistory: [5.4, 5.8, 5.6, 6.3, 6.5, 6.2, 4.6, 4.3, 5.3, 5.9, 6.2, 6.4, 6.0, 5.8, 6.1],
  }),
  combine({
    id: 'K-02', name: 'К-02', status: 'unloading', task: 'Вивантаження на ходу · П-12', fieldId: 'P-12', ...placeOnPath(k02Path, 0.3),
    speedKmh: 5.1, operator: 'Р. Шевчук', hopperT: 6.3, yieldTHa: 4.8, moisturePct: 14.6, lossPct: 0.9, engineLoadPct: 71, rpm: 1920,
    harvestedHaToday: 18.2, harvestedTToday: 87.4, fieldProgressPct: 30, serviceInH: 160,
    yieldHistory: [4.6, 4.9, 4.7, 5.0, 4.8, 4.5, 4.9, 5.1, 4.7, 4.8, 4.6, 4.9, 5.0, 4.8, 4.8],
  }),
  combine({
    id: 'K-03', name: 'К-03', status: 'maintenance', task: 'ТО · заміна ножів до 16:00', pos: fromLocal(-130, 860), operator: '—', fuelPct: 73,
  }),
]

export const INITIAL_UNITS: Unit[] = [...swarmADrones, ...swarmBDrones, ...swarmCDrones, ...tractors, ...combines]

export const INITIAL_SWARMS: Swarm[] = [
  {
    id: 'SW-A', name: 'Рій A', droneIds: swarmADrones.map((d) => d.id), status: 'spraying', formation: 'лінія, крок 40 м',
    mission: { id: 'MSN-0412', params: SWARM_A_PARAMS, droneIds: swarmADrones.map((d) => d.id), lanes: planA.lanes, laneLengthM: planA.laneLengthM, areaHa: planA.treatedHa, startedAt: now - 82 * 60_000 },
  },
  { id: 'SW-B', name: 'Рій B', droneIds: swarmBDrones.map((d) => d.id), status: 'rtb', formation: 'клин' },
  { id: 'SW-C', name: 'Рій C', droneIds: swarmCDrones.map((d) => d.id), status: 'charging', formation: 'лінія, крок 40 м' },
]

export const ALL_FIELD_IDS = FIELDS.map((f) => f.id)
