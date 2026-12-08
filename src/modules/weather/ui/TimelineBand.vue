<script setup lang="ts">
import { computed } from 'vue'
import { useOpsStore } from '@/stores/ops'
import { useWeatherStore } from '../store'

const props = defineProps<{ at: (ts: number) => number }>()
const ops = useOpsStore()
const ws = useWeatherStore()

/** Hazard window over the sector for every storm that reaches it. */
const bands = computed(() =>
  ws.assessments
    .filter((a) => a.sectorWindow && a.level !== 'none')
    .map((a) => {
      const from = props.at(ops.now + a.sectorWindow!.from * 60_000)
      const to = props.at(ops.now + a.sectorWindow!.to * 60_000)
      return { id: a.stormId, left: from, width: Math.max(0.6, to - from), row: 0 }
    })
    .sort((x, y) => x.left - y.left)
    .map((b, _i, all) => stack(b, all)),
)

/** Labels of overlapping windows go to the next row (≈ 8% of the track per label). */
const LABEL_W = 8
function stack<T extends { left: number; row: number }>(b: T, all: T[]): T {
  const before = all.slice(0, all.indexOf(b))
  let row = 0
  while (before.some((o) => o.row === row && b.left < o.left + LABEL_W)) row++
  b.row = row
  return b
}
</script>

<template>
  <div
    v-for="b in bands"
    :key="b.id"
    class="wx-band"
    :style="{ left: `calc(72px + (100% - 72px) * ${b.left / 100})`, width: `calc((100% - 72px) * ${b.width / 100})` }"
    :title="`Вікно небезпеки ${b.id}`"
  >
    <span class="mono" :style="{ top: `${-15 + b.row * 13}px` }">Вікно {{ b.id }}</span>
  </div>
</template>

<style scoped>
.wx-band {
  position: absolute;
  z-index: 1;
  top: -4px;
  bottom: 14px;
  border-left: 1px dashed var(--c-warning);
  border-right: 1px dashed var(--c-warning);
  background: var(--wx-window-bg);
  pointer-events: none;
}
.wx-band span {
  position: absolute;
  left: 0;
  padding: 0 4px;
  border-radius: 2px;
  background: var(--c-panel);
  line-height: 13px;
  font-size: 10px;
  color: var(--c-warning);
  white-space: nowrap;
}
</style>
