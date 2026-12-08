import type { EventStatus, Severity, SwarmStatus, UnitStatus } from '@/types'

export const nf1 = (v: number) => v.toFixed(1)
export const nf0 = (v: number) => Math.round(v).toLocaleString('uk-UA')

export function clock(ts: number, withSeconds = true): string {
  return new Date(ts).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', second: withSeconds ? '2-digit' : undefined })
}

export function mmss(totalMin: number): string {
  const m = Math.max(0, totalMin)
  const h = Math.floor(m / 60)
  const mm = Math.floor(m % 60)
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function ago(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}:${String(s % 60).padStart(2, '0')} тому` : `${s} с тому`
}

export function compass(deg: number): string {
  const dirs = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх']
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}

export const swarmStatusTag: Record<SwarmStatus, { text: string; tone: 'accent' | 'warning' | 'critical' | 'neutral' }> = {
  spraying: { text: 'ОБПРИСК.', tone: 'accent' },
  paused: { text: 'ПАУЗА', tone: 'warning' },
  hover: { text: 'ЗАВИС.', tone: 'neutral' },
  rtb: { text: 'RTB', tone: 'warning' },
  charging: { text: 'ЗАРЯДЖ.', tone: 'neutral' },
  ready: { text: 'ГОТОВИЙ', tone: 'neutral' },
  estop: { text: 'E-STOP', tone: 'critical' },
}

export const unitStatusText: Record<UnitStatus, string> = {
  working: 'В роботі',
  transit: 'Переїзд',
  rtb: 'Повернення',
  idle: 'Простій',
  charging: 'Заряджання',
  ready: 'Готовий',
  paused: 'Пауза',
  hover: 'Зависання',
  offline: "Немає зв'язку",
  maintenance: 'ТО',
  unloading: 'Вивантаження',
  estop: 'Аварійна зупинка',
}

export const severityText: Record<Severity, string> = {
  critical: 'Критична',
  warning: 'Попередження',
  info: 'Інфо',
}

export const eventStatusText: Record<EventStatus, string> = {
  new: 'Нова',
  ack: 'Підтверджено',
  resolved: 'Вирішено',
  closed: 'Закрито',
}

export const fieldName = (id?: string) => (id ? id.replace('P-', 'П-') : '—')
