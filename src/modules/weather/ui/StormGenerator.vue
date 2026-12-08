<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { IconCalendarTime, IconCloudStorm, IconTrash, IconX } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { fieldName } from '@/lib/format'
import { untilText } from '../text'
import { useWeatherStore } from '../store'
import { APPROACH, STORM_TYPES, stormShort } from '../presets'
import type { EF, StormType } from '../types'
import { STORM_ICON, etaText } from './labels'

const ws = useWeatherStore()
const ops = useOpsStore()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const type = ref<StormType>('thunderstorm')
const ef = ref<EF>(3)
const from = ref<number>(315)
const eta = ref(20)
const EFS: EF[] = [0, 1, 2, 3, 4, 5]
const TYPE_LABEL: Record<StormType, string> = {
  thunderstorm: 'Гроза з градом',
  squall: 'Шквал',
  windstorm: 'Буревій',
  hurricane: 'Ураган',
  tornado: 'Торнадо',
}

function generate() {
  ws.generate({ type: type.value, ef: type.value === 'tornado' ? ef.value : undefined, fromDeg: from.value, etaMin: eta.value })
  open.value = false
}

const active = computed(() =>
  ws.storms.map((s) => {
    const w = ws.assessmentById.get(s.id)?.sectorWindow
    return { s, icon: STORM_ICON[s.type], label: s.name ? `${stormShort(s.type, s.ef)} «${s.name}»` : stormShort(s.type, s.ef), eta: w ? (w.from < 0.5 ? 'над сектором' : `сектор через ${etaText(w.from)}`) : 'повз сектор' }
  }),
)

function onDoc(e: PointerEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', onDoc)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDoc)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div ref="root" class="gen">
    <button
      class="icon-btn gen__btn"
      :aria-expanded="open"
      aria-haspopup="dialog"
      aria-label="Генератор штормів"
      title="Генератор штормів · мок-дані"
      @click="open = !open"
    >
      <IconCloudStorm :size="15" />
    </button>

    <div v-if="open" class="gen__pop" role="dialog" aria-label="Генератор штормів">
      <div class="gen__head">
        <b>Генератор штормів</b>
        <span class="mono dim">мок-дані</span>
        <span class="grow"></span>
        <button class="icon-btn collapse-btn" aria-label="Закрити" @click="open = false"><IconX :size="15" /></button>
      </div>

      <div class="gen__body">
        <div class="field">
          <span class="field__label">Тип</span>
          <div class="gen__types" role="radiogroup" aria-label="Тип шторму">
            <button v-for="t in STORM_TYPES" :key="t" role="radio" :aria-checked="type === t" @click="type = t">
              <component :is="STORM_ICON[t]" :size="15" />{{ TYPE_LABEL[t] }}
            </button>
          </div>
        </div>

        <div v-if="type === 'tornado'" class="field">
          <span class="field__label">Шкала EF (Фуджити)</span>
          <div class="seg" role="radiogroup" aria-label="Шкала EF">
            <button v-for="e in EFS" :key="e" role="radio" class="mono" :aria-checked="ef === e" @click="ef = e">EF{{ e }}</button>
          </div>
        </div>

        <div class="field">
          <span class="field__label">Напрям підходу</span>
          <div class="gen__dirs" role="radiogroup" aria-label="Звідки підходить шторм">
            <button v-for="d in APPROACH" :key="d.id" role="radio" :aria-checked="from === d.deg" @click="from = d.deg">{{ d.label }}</button>
          </div>
        </div>

        <label class="field">
          <span class="field__label gen__row">ETA фронту до центру сектора <span class="mono">{{ eta }} хв</span></span>
          <input v-model.number="eta" class="gen__range" type="range" min="5" max="60" step="1" />
        </label>

        <button class="btn btn--primary" @click="generate"><component :is="STORM_ICON[type]" :size="16" stroke="2" /> Згенерувати</button>
      </div>

      <div v-if="ws.scheduled.length" class="gen__list">
        <div class="gen__row"><span class="label">Заплановано</span></div>
        <div v-for="x in ws.scheduled" :key="x.id" class="gen__item">
          <IconCalendarTime :size="15" class="muted" />
          <span class="grow">{{ ops.sourceName(x.swarmId) }} · {{ fieldName(x.fieldId) }} о <span class="mono">{{ x.atLabel }}</span> <span class="dim">· {{ untilText((x.atSim - ws.simNow) / 60_000) }}</span><span v-if="x.postponed" class="dim"> · відкладено ×{{ x.postponed }}</span></span>
          <button class="icon-btn collapse-btn" :aria-label="`Скасувати старт ${x.id}`" title="Скасувати" @click="ws.cancelScheduled(x.id)"><IconX :size="15" /></button>
        </div>
      </div>
      <div v-if="active.length" class="gen__list">
        <div class="gen__row"><span class="label">Активні</span><button class="btn btn--sm" @click="ws.clearAll()">Очистити всі</button></div>
        <div v-for="x in active" :key="x.s.id" class="gen__item">
          <component :is="x.icon" :size="15" class="muted" />
          <span class="mono">{{ x.s.id }}</span>
          <span class="grow muted">{{ x.label }} · {{ x.eta }}</span>
          <button class="icon-btn collapse-btn" :aria-label="`Видалити ${x.s.id}`" @click="ws.remove(x.s.id)"><IconTrash :size="15" /></button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gen {
  position: relative;
  display: flex;
}
.gen__btn {
  width: 26px;
  height: 26px;
}
.gen__pop {
  position: absolute;
  z-index: 30;
  top: calc(100% + 11px);
  right: -8px;
  width: 320px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-lg);
  background: var(--c-panel);
  color: var(--c-text);
  font-size: var(--fs-sm);
  white-space: normal;
}
.gen__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 14px;
  border-bottom: 1px solid var(--c-line);
}
.gen__head b {
  font-weight: 600;
  font-size: var(--fs-md);
}
.gen__body {
  padding: 12px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.gen__types {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}
.gen__types button,
.gen__dirs button {
  height: 30px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border: 1px solid var(--c-line);
  border-radius: 5px;
  background: transparent;
  color: var(--c-text-2);
  cursor: pointer;
  font-size: var(--fs-sm);
}
.gen__dirs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
.gen__dirs button {
  justify-content: center;
}
.gen__types button[aria-checked='true'],
.gen__dirs button[aria-checked='true'] {
  border-color: var(--c-line-max);
  background: var(--c-raised);
  color: var(--c-text);
  font-weight: 500;
}
.gen__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.gen__row .mono {
  color: var(--c-text);
}
.gen__range {
  width: 100%;
  accent-color: var(--c-text-2);
}
.gen__list {
  border-top: 1px solid var(--c-line);
  padding: 10px 8px 8px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.gen__item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.gen__item .grow {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
