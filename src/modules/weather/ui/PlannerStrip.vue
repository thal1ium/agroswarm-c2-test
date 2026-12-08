<script setup lang="ts">
/** W3: 6-hour weather strip over the planned field, with «Зараз» / «Обрано» intervals. */
import { computed } from 'vue'
import { IconSun } from '@tabler/icons-vue'
import { fieldName } from '@/lib/format'
import { formatDuration } from '@/lib/mission'
import { dbzFromRate } from '../engine/fields'
import { GUST_LIMIT_MS, overlap, phenomenonText } from '../engine/window'
import { RAMPS, rampColor } from '../map/palettes'
import { PHENOMENON_ICON } from './labels'
import { usePlannerWeather } from './usePlannerWeather'

const { api, ws, analysis, chosen, interval, at } = usePlannerWeather()
const SPAN = 360

const slots = computed(() => {
  const ramp = RAMPS.dbz[ws.mode.palette]
  const list = analysis.value.slots
  return list.map((s, k) => {
    const prev = list[k - 1]
    const next = list[k + 1]
    const [r, g, b] = rampColor({ ...ramp, stepped: false }, Math.max(18, dbzFromRate(s.rateMmH)))
    return {
      ...s,
      icon: s.kind === 'clear' ? IconSun : PHENOMENON_ICON[s.kind],
      bar: s.rateMmH > 0 ? Math.max(3, Math.min(30, (s.rateMmH / 60) * 30)) : 1,
      color: s.rateMmH > 0 ? `rgb(${r} ${g} ${b})` : 'var(--c-line-max)',
      gustHigh: s.gustMs > GUST_LIMIT_MS,
      edgeL: s.noFly && !prev?.noFly,
      edgeR: s.noFly && !next?.noFly,
    }
  })
})

const pct = (min: number) => `${(Math.max(0, Math.min(SPAN, min)) / SPAN) * 100}%`
const nowBar = computed(() => {
  const d = api.ctx.durationMin
  const hit = overlap(analysis.value.windows, 0, d)
  // «now» slides with the clock: show it relative
  return { left: pct(0), width: `calc(${pct(d)})`, text: `зараз · ${formatDuration(d)}${hit.min ? ` · ${phenomenonText(hit.kind)}` : ''}`, blocked: hit.min > 0 }
})
const chosenBar = computed(() => {
  const { a, b } = interval.value
  const text =
    chosen.value.id === 'now' ? `зараз · ${formatDuration(b - a)}`
    : chosen.value.id === 'partial' ? `зараз–${at(b)} · частково`
    : `${at(a)}–${at(b)}`
  return { left: pct(a), width: `calc(${pct(b)} - ${pct(a)})`, text }
})
/** axis of a strip that slides with «now»: relative hours */
const tick = (min: number) => (min === 0 ? 'зараз' : `+${min / 60} год`)
</script>

<template>
  <section class="wxw" aria-label="Погодне вікно для місії">
    <div class="wxw__head">
      <span class="label">Погода над {{ fieldName(api.ctx.fieldId) }} · наступні {{ SPAN / 60 }} год</span>
      <span class="grow"></span>
      <span class="wxw__key"><i class="wxw__nofly"></i>не літати</span>
      <span class="mono">ліміт вітру {{ GUST_LIMIT_MS }} м/с</span>
    </div>
    <div class="wxw__grid">
      <span class="wxw__rl">Тип</span>
      <span v-for="s in slots" :key="`k${s.from}`" class="wxw__c wxw__ic" :class="{ nf: s.noFly, l: s.edgeL, r: s.edgeR, t: true }" :title="`+${s.from}–${s.to} хв`">
        <component :is="s.icon" :size="14" :class="s.noFly ? 't-warning' : 'muted'" />
      </span>

      <span class="wxw__rl">мм/год</span>
      <span v-for="s in slots" :key="`r${s.from}`" class="wxw__c wxw__bar" :class="{ nf: s.noFly, l: s.edgeL, r: s.edgeR }" :title="`${s.rateMmH} мм/год`">
        <i :style="{ height: `${s.bar}px`, background: s.color }"></i>
      </span>

      <span class="wxw__rl">Пориви</span>
      <span v-for="s in slots" :key="`g${s.from}`" class="wxw__c mono wxw__gust" :class="{ nf: s.noFly, l: s.edgeL, r: s.edgeR, b: true, hi: s.gustHigh }">{{ s.gustMs >= 10 ? Math.round(s.gustMs) : s.gustMs.toFixed(1) }}</span>

      <span></span>
      <span v-for="s in slots" :key="`t${s.from}`" class="wxw__c mono wxw__time">{{ s.from % 60 === 0 ? tick(s.from) : '' }}</span>
    </div>
    <div class="wxw__lines">
      <span>Зараз</span>
      <div class="wxw__track">
        <div class="wxw__iv mono" :class="{ blocked: nowBar.blocked }" :style="{ left: nowBar.left, width: nowBar.width }">{{ nowBar.text }}</div>
      </div>
      <span class="wxw__on">Обрано</span>
      <div class="wxw__track">
        <div class="wxw__iv wxw__iv--sel mono" :style="{ left: chosenBar.left, width: chosenBar.width }">{{ chosenBar.text }}</div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.wxw {
  position: absolute;
  z-index: 2;
  left: 12px;
  right: 64px;
  bottom: 80px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  background: var(--c-panel);
  font-size: var(--fs-xs);
  color: var(--c-text-2);
}
.wxw__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.wxw__key {
  display: flex;
  align-items: center;
  gap: 5px;
}
.wxw__nofly {
  width: 12px;
  height: 8px;
  border: 1px solid var(--c-warning);
  background: rgb(245 165 36 / 0.18);
}
.wxw__grid {
  display: grid;
  grid-template-columns: 52px repeat(12, minmax(0, 1fr));
  align-items: end;
}
.wxw__rl {
  align-self: center;
}
.wxw__c {
  display: flex;
  justify-content: center;
  border: 1px dashed transparent;
  border-top: 0;
  border-bottom: 0;
}
.wxw__c.nf {
  background: var(--wx-window-bg);
}
.wxw__c.nf.l {
  border-left-color: var(--c-warning);
}
.wxw__c.nf.r {
  border-right-color: var(--c-warning);
}
.wxw__c.nf.t {
  border-top: 1px dashed var(--c-warning);
}
.wxw__c.nf.b {
  border-bottom: 1px dashed var(--c-warning);
}
.wxw__ic {
  padding: 3px 0;
}
.wxw__bar {
  height: 30px;
  align-items: flex-end;
}
.wxw__bar i {
  width: 60%;
}
.wxw__gust {
  padding: 3px 0;
}
.wxw__gust.hi {
  color: var(--c-warning);
  font-weight: 600;
}
.wxw__time {
  justify-content: flex-start;
  color: var(--c-text-3);
  font-size: 10px;
  padding-top: 2px;
}
.wxw__lines {
  display: grid;
  grid-template-columns: 52px 1fr;
  gap: 4px 0;
  align-items: center;
}
.wxw__on {
  color: var(--c-text);
}
.wxw__track {
  position: relative;
  height: 16px;
  background: var(--c-chrome);
  border-radius: 3px;
}
.wxw__iv {
  position: absolute;
  top: 0;
  height: 16px;
  padding-left: 6px;
  border: 1px solid var(--c-line-max);
  border-radius: 3px;
  line-height: 14px;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  color: var(--c-text-2);
}
.wxw__iv.blocked {
  border-style: dashed;
  border-color: var(--c-warning);
  color: var(--c-warning);
}
.wxw__iv--sel {
  border-color: var(--c-accent);
  background: var(--c-accent);
  color: var(--c-on-accent);
  font-weight: 600;
  line-height: 14px;
}
</style>
