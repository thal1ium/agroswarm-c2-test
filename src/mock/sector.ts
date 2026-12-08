import { fromLocal } from '@/lib/geo'
import type { Field, NoFlyZone, Site, Weather } from '@/types'

/** Mock geography: «Полтава-Схід», sector 3. Coordinates are defined in metres from ORIGIN. */
const poly = (pts: [number, number][]) => pts.map(([x, y]) => fromLocal(x, y))

export const FARM_NAME = 'Госп. «Полтава-Схід» · Сектор 3'

export const FIELDS: Field[] = [
  { id: 'P-14', name: 'П-14', crop: 'Соняшник', polygon: poly([[200, 900], [1100, 960], [1150, 1620], [230, 1660]]) },
  { id: 'P-11', name: 'П-11', crop: 'Пшениця озима', polygon: poly([[1300, 1000], [2060, 950], [2030, 1630], [1320, 1600]]) },
  { id: 'P-09', name: 'П-09', crop: 'Кукурудза', polygon: poly([[250, 100], [1100, 60], [1080, 720], [200, 700]]) },
  { id: 'P-12', name: 'П-12', crop: 'Ячмінь ярий', polygon: poly([[1300, 80], [1980, 40], [2000, 700], [1290, 690]]) },
]

export const NO_FLY_ZONES: NoFlyZone[] = [
  { id: 'NFZ-1', name: 'Пасіка', center: fromLocal(1160, 170), radiusM: 70, bufferM: 50 },
]

export const BASE: Site = { id: 'BASE-1', name: 'База-1', pos: fromLocal(-160, 820) }
export const REFILL_POINT: Site = { id: 'RF-T03', name: 'Точка дозаправки · Т-03', pos: fromLocal(660, 790) }

export const INITIAL_WEATHER: Weather = {
  windMs: 3.4,
  windDirDeg: 315,
  gustMs: 4.6,
  tempC: 14,
  humidityPct: 58,
  rainNext3hMm: 0,
}

export const PRODUCTS = [
  'Фунгіцид · бакова суміш №1',
  'Гербіцид · бакова суміш №3',
  'Інсектицид · бакова суміш №2',
  'Мікродобрива · листкове живлення',
]

export const fieldById = (id: string) => FIELDS.find((f) => f.id === id)
