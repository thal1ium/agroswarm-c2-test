import type { OpsEvent } from '@/types'

function todayAt(hms: string): number {
  const [h, m, s] = hms.split(':').map(Number)
  const d = new Date()
  d.setHours(h, m, s, 0)
  // keep mock history in the past even when the app is opened early in the morning
  return d.getTime() > Date.now() ? d.getTime() - 24 * 3600_000 : d.getTime()
}

let seq = 2291
export const nextEventId = () => `EVT-${++seq}`

export const INITIAL_EVENTS: OpsEvent[] = [
  {
    id: 'EVT-2291', ts: Date.now() - 2 * 60_000, severity: 'warning', source: 'T-04', fieldId: 'P-12', status: 'new',
    text: "Втрата зв'язку понад 6 хв під час руху",
    detail: 'Трактор рухався до П-12 з причепом. Автопілот налаштований на зупинку після 10 хв без зв\'язку.',
  },
  { id: 'EVT-2290', ts: todayAt('14:02:47'), severity: 'warning', source: 'SW-B', fieldId: 'P-11', status: 'new', text: 'АКБ 22% на D-B1, D-B3 · автоматичне повернення на базу' },
  { id: 'EVT-2289', ts: todayAt('13:58:03'), severity: 'critical', source: 'D-B2', fieldId: 'P-11', status: 'ack', text: 'Вхід у буфер NFZ «пасіка» на 4 м · автоматичний обхід виконано', assignee: 'Оператор 1' },
  { id: 'EVT-2288', ts: todayAt('13:51:08'), severity: 'info', source: 'D-A4', fieldId: 'P-14', status: 'closed', text: 'Дозаправка бака 40 л · точка Т-03' },
  { id: 'EVT-2287', ts: todayAt('13:44:30'), severity: 'warning', source: 'K-01', fieldId: 'P-11', status: 'ack', text: 'Втрати зерна 1.4% понад поріг 1.0% · 3 проходи' },
  { id: 'EVT-2286', ts: todayAt('13:40:22'), severity: 'info', source: 'SW-B', fieldId: 'P-11', status: 'closed', text: 'Місію MSN-0409 завершено · П-11, 48.2 га, 482 л' },
  { id: 'EVT-2285', ts: todayAt('13:31:15'), severity: 'warning', source: 'Сектор 3', status: 'resolved', text: 'Пориви вітру до 6.2 м/с · обприскування призупинено на 9 хв' },
  { id: 'EVT-2284', ts: todayAt('13:12:54'), severity: 'info', source: 'K-02', fieldId: 'P-12', status: 'closed', text: 'Вивантаження на ходу в Т-02 · 10.6 т' },
  { id: 'EVT-2283', ts: todayAt('12:47:31'), severity: 'info', source: 'SW-A', fieldId: 'P-14', status: 'closed', text: 'Зліт 6 бортів · місія MSN-0412 · П-14' },
]
