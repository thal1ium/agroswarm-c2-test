<script setup lang="ts">
import { computed } from 'vue'
import { useOpsStore } from '@/stores/ops'
import { fieldName } from '@/lib/format'
import { useModules } from '@/modules/registry'

const store = useOpsStore()
const { timelineBands } = useModules()
const START_H = 6
const END_H = 20

const dayStart = computed(() => {
  const d = new Date(store.now)
  d.setHours(START_H, 0, 0, 0)
  return d.getTime()
})
const span = (END_H - START_H) * 3600_000
const at = (ts: number) => Math.min(100, Math.max(0, ((ts - dayStart.value) / span) * 100))
const h = (hh: number, mm = 0): number => dayStart.value + ((hh - START_H) * 60 + mm) * 60_000

interface Bar {
  from: number
  to: number
  text: string
  kind: 'active' | 'done' | 'planned'
}

const rows = computed(() => {
  const out: { name: string; bars: Bar[] }[] = []
  for (const s of store.swarms) {
    const bars: Bar[] = []
    if (s.id === 'SW-B') bars.push({ from: h(11, 10), to: h(13, 40), text: 'П-11 · завершено', kind: 'done' })
    let freeAt = store.now
    if (s.mission) {
      const p = store.swarmProgress(s)
      freeAt = Math.max(store.now + (p?.etaMin ?? 0) * 60_000, store.now + 5 * 60_000)
      bars.push({ from: s.mission.startedAt, to: freeAt, text: fieldName(s.mission.params.fieldId), kind: s.status === 'spraying' ? 'active' : 'done' })
    }
    // next planned job: after the current mission plus a recharge window
    if (s.id === 'SW-A') bars.push({ from: freeAt + 30 * 60_000, to: freeAt + 120 * 60_000, text: 'П-09 · план', kind: 'planned' })
    out.push({ name: s.name, bars })
  }
  out.push({ name: 'Т-01', bars: [{ from: h(7, 10), to: h(16, 0), text: 'Культивація П-09', kind: 'done' }] })
  out.push({ name: 'К-01', bars: [{ from: h(8, 0), to: h(17, 40), text: 'Збирання П-11', kind: 'done' }] })
  return out
})
const hours = [6, 8, 10, 12, 14, 16, 18, 20]
</script>

<template>
  <section class="tl" aria-label="Таймлайн місій">
    <div class="tl__head"><span class="label">Таймлайн місій · сьогодні</span><span class="mono dim">06:00 — 20:00</span></div>
    <div class="tl__grid">
      <div v-for="r in rows" :key="r.name" class="tl__row">
        <span class="tl__name">{{ r.name }}</span>
        <div class="tl__track">
          <div
            v-for="(b, i) in r.bars"
            :key="i"
            class="tl__bar"
            :data-kind="b.kind"
            :style="{ left: `${at(b.from)}%`, width: `${Math.max(1.5, at(b.to) - at(b.from))}%` }"
            :title="b.text"
          >
            {{ b.text }}
          </div>
        </div>
      </div>
      <div class="tl__axis">
        <span></span>
        <div class="tl__ticks mono">
          <span v-for="hh in hours" :key="hh" :style="{ left: `${((hh - START_H) / (END_H - START_H)) * 100}%` }">{{ String(hh).padStart(2, '0') }}</span>
        </div>
      </div>
      <component :is="c" v-for="(c, i) in timelineBands" :key="`band-${i}`" :at="at" />
      <div class="tl__now" :style="{ left: `calc(64px + 8px + (100% - 72px) * ${at(store.now) / 100})` }"></div>
    </div>
  </section>
</template>

<style scoped>
.tl {
  flex: 1;
  min-width: 0;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tl__head {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-xs);
}
.tl__grid {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--fs-xs);
}
.tl__row,
.tl__axis {
  display: grid;
  grid-template-columns: 64px 1fr;
  gap: 8px;
  align-items: center;
}
.tl__name {
  color: var(--c-text-2);
}
.tl__track {
  position: relative;
  height: 18px;
  background: var(--c-chrome);
  border-radius: 3px;
}
.tl__bar {
  position: absolute;
  top: 0;
  height: 18px;
  line-height: 18px;
  padding: 0 6px;
  border-radius: 3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: var(--c-line-strong);
  color: var(--c-text);
}
.tl__bar[data-kind='active'] {
  background: var(--c-accent);
  color: var(--c-on-accent);
  font-weight: 600;
}
.tl__bar[data-kind='planned'] {
  background: transparent;
  border: 1px dashed var(--c-line-max);
  line-height: 16px;
  color: var(--c-text-3);
}
.tl__ticks {
  position: relative;
  height: 12px;
  color: var(--c-text-3);
  font-size: 10px;
}
.tl__ticks span {
  position: absolute;
  transform: translateX(-50%);
}
.tl__ticks span:first-child {
  transform: none;
}
.tl__ticks span:last-child {
  transform: translateX(-100%);
}
.tl__now {
  position: absolute;
  top: -4px;
  bottom: 14px;
  width: 1px;
  background: var(--c-text);
}
</style>
