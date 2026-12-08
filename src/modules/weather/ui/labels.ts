import type { Component } from 'vue'
import { IconBolt, IconCloudRain, IconCloudSnow, IconCloudStorm, IconSnowflake, IconStorm, IconTornado, IconWind } from '@tabler/icons-vue'
import { fieldName } from '@/lib/format'
import type { AlertLevel, Impact, PhenomenonKind, StormType } from '../types'

export const STORM_ICON: Record<StormType, Component> = {
  thunderstorm: IconCloudStorm,
  squall: IconWind,
  windstorm: IconWind,
  hurricane: IconStorm,
  tornado: IconTornado,
}

export const PHENOMENON_ICON: Record<PhenomenonKind, Component> = {
  rain: IconCloudRain,
  shower: IconCloudRain,
  hail: IconCloudSnow,
  lightning: IconBolt,
  gust: IconWind,
  snow: IconSnowflake,
  sleet: IconCloudSnow,
  freezing_rain: IconCloudRain,
  tornado: IconTornado,
}

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
const COMPASS = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх']
const idx8 = (deg: number) => Math.round((((deg % 360) + 360) % 360) / 45) % 8
export const arrow = (deg: number) => ARROWS[idx8(deg)]
export const compass8 = (deg: number) => COMPASS[idx8(deg)]

export const LEVEL_TEXT: Record<AlertLevel, string> = {
  none: 'немає',
  info: 'прогноз',
  warning: 'небезпека',
  critical: 'критична',
}

/** Where the alert lands, as the operator reads it: a swarm in the air → its field. */
export function placeOf(i: Impact | undefined): string {
  if (!i) return 'Сектор 3'
  if (i.target.kind === 'air' && i.target.fieldId) return fieldName(i.target.fieldId)
  return i.target.name
}

export function statusText(i: Impact): { text: string; tone: 'warning' | 'critical' | 'dim'; tag: boolean } {
  switch (i.status) {
    case 'late':
      return { text: 'не встигає', tone: 'critical', tag: true }
    case 'conflict':
      return { text: i.target.kind === 'rtb' ? 'впритул' : 'конфлікт', tone: 'warning', tag: true }
    case 'unsheltered':
      return { text: 'не укрито', tone: 'warning', tag: false }
    case 'sheltered':
      return { text: 'укрито', tone: 'dim', tag: false }
    case 'stop':
      return { text: i.level === 'critical' ? 'укрити' : 'зупинити', tone: i.level === 'critical' ? 'critical' : 'warning', tag: false }
    case 'stopped':
      return { text: 'стоїть', tone: 'dim', tag: false }
    case 'ok':
      return { text: i.target.kind === 'ground' ? 'стежити' : 'встигає', tone: 'dim', tag: false }
  }
}

export const etaText = (min: number) => (min < 0.5 ? 'зараз' : `${Math.round(min)} хв`)

/** Minutes → «06:48» (mm:ss), the countdown format of W1. */
export function countdown(min: number): string {
  const s = Math.max(0, Math.round(min * 60))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
