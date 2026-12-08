<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  IconArrowBackUp,
  IconChevronDown,
  IconEye,
  IconPlayerStop,
  IconTractor,
  IconTruck,
  IconUserCircle,
  IconWheat,
} from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { ago, fieldName, nf0, nf1, unitStatusText } from '@/lib/format'
import ProgressBar from '@/components/ui/ProgressBar.vue'
import BarChart from '@/components/ui/BarChart.vue'
import type { Combine, Tractor } from '@/types'

const props = defineProps<{ id: string }>()
const store = useOpsStore()
const router = useRouter()

const ground = computed(() => store.units.filter((u): u is Tractor | Combine => u.kind !== 'drone'))
const unit = computed(() => ground.value.find((u) => u.id === props.id))
const combine = computed(() => (unit.value?.kind === 'combine' ? unit.value : undefined))
const tractor = computed(() => (unit.value?.kind === 'tractor' ? unit.value : undefined))
const cam = ref<'front' | 'hopper' | 'rear'>('front')
const range = ref<'2h' | 'shift' | 'field'>('2h')
const working = computed(() => unit.value && ['working', 'transit', 'unloading'].includes(unit.value.status))
const toneTag = computed(() =>
  unit.value?.status === 'working' ? 'tag--accent' : unit.value?.status === 'offline' ? 'tag--warning' : unit.value?.status === 'estop' ? 'tag--critical' : '',
)
const lat = computed(() => unit.value?.pos[1].toFixed(4))
const lng = computed(() => unit.value?.pos[0].toFixed(4))
</script>

<template>
  <div v-if="unit" class="unit">
    <header class="unit__head">
      <RouterLink to="/" class="icon-btn" aria-label="Назад до карти"><IconArrowBackUp :size="16" /></RouterLink>
      <div class="unit__glyph" aria-hidden="true">
        <IconWheat v-if="combine" :size="22" stroke="1.5" />
        <IconTractor v-else :size="22" stroke="1.5" />
      </div>
      <div class="unit__id">
        <div class="unit__name">
          <h1>{{ combine ? 'Комбайн' : 'Трактор' }} {{ unit.name }}</h1>
          <span class="tag" :class="toneTag">{{ unitStatusText[unit.status].toUpperCase() }}</span>
        </div>
        <span class="muted fs-sm">{{ unit.task }} · оператор {{ unit.operator }} · автопілот RTK</span>
      </div>
      <label class="field__box unit__switch">
        <span class="sr-only">Інша техніка</span>
        <select :value="unit.id" @change="router.push(`/units/${($event.target as HTMLSelectElement).value}`)">
          <option v-for="u in ground" :key="u.id" :value="u.id">{{ u.name }} · {{ unitStatusText[u.status] }}</option>
        </select>
        <IconChevronDown :size="14" class="muted" />
      </label>
      <div class="grow"></div>
      <div class="unit__actions">
        <button v-if="combine" class="btn" @click="store.callTransport(unit.id)"><IconTruck :size="16" /> Викликати транспорт</button>
        <button class="btn" @click="store.log('info', unit.id, `${unit.name}: виклик оператора ${unit.operator}`)"><IconUserCircle :size="16" /> Зв'язок з оператором</button>
        <button class="btn btn--danger" :disabled="!working" @click="store.stopUnit(unit.id)"><IconPlayerStop :size="16" /> Зупинити</button>
      </div>
    </header>

    <div class="unit__grid">
      <!-- camera -->
      <section class="panel cam-panel">
        <div class="panel__head">
          <div class="cam-head">
            <span class="label">Камера</span>
            <div class="seg" role="tablist" aria-label="Камера">
              <button role="tab" :aria-selected="cam === 'front'" @click="cam = 'front'">{{ combine ? 'Жатка' : 'Передня' }}</button>
              <button role="tab" :aria-selected="cam === 'hopper'" @click="cam = 'hopper'">{{ combine ? 'Бункер' : 'Агрегат' }}</button>
              <button role="tab" :aria-selected="cam === 'rear'" @click="cam = 'rear'">Задня</button>
            </div>
          </div>
          <span class="mono dim fs-xs">720p · 24 fps · 180 мс</span>
        </div>
        <div class="cam">
          <div class="cam__empty"><IconEye :size="24" stroke="1.5" /><span>Відеопотік недоступний у демо-режимі</span></div>
          <div class="cam__tl mono">{{ lat }} N · {{ lng }} E · курс {{ String(Math.round(unit.headingDeg)).padStart(3, '0') }}°</div>
          <div v-if="working" class="cam__tr mono"><i></i>REC</div>
          <div v-if="combine" class="cam__bl mono">Висота зрізу 14 см · мотовило 1.12</div>
        </div>
      </section>

      <!-- telemetry -->
      <section class="panel">
        <div class="panel__head"><span class="label">Телеметрія</span><span class="mono dim fs-xs">оновлено {{ ago(unit.lastSeen, store.now) }}</span></div>
        <div class="kpis">
          <div><div class="label">Швидкість</div><div class="mono kpi">{{ nf1(unit.speedKmh) }} <small>км/год</small></div></div>
          <template v-if="combine">
            <div><div class="label">Урожайність</div><div class="mono kpi t-accent">{{ nf1(combine.yieldTHa) }} <small>т/га</small></div></div>
            <div><div class="label">Навантаження ДВЗ</div><div class="mono kpi">{{ combine.engineLoadPct }} <small>%</small></div></div>
            <div><div class="label">Оберти</div><div class="mono kpi">{{ nf0(combine.rpm) }} <small>об/хв</small></div></div>
            <div><div class="label">Вологість зерна</div><div class="mono kpi">{{ nf1(combine.moisturePct) }} <small>%</small></div></div>
            <div><div class="label">Втрати</div><div class="mono kpi" :class="{ 't-warning': combine.lossPct > 1 }">{{ nf1(combine.lossPct) }} <small>%</small></div></div>
          </template>
          <template v-else-if="tractor">
            <div><div class="label">Курс</div><div class="mono kpi">{{ Math.round(unit.headingDeg) }}°</div></div>
            <div><div class="label">Зв'язок</div><div class="mono kpi" :class="{ 't-warning': unit.status === 'offline' }">{{ unit.linkDbm }} <small>dBm</small></div></div>
            <div><div class="label">Агрегат</div><div class="kpi kpi--text">{{ tractor.implement }}</div></div>
          </template>
        </div>
        <div class="bars">
          <div v-if="combine" class="bars__item">
            <div class="bars__row"><span class="muted">Бункер</span><span class="mono">{{ nf1(combine.hopperT) }} / {{ nf1(combine.hopperCapT) }} т · {{ Math.round((combine.hopperT / combine.hopperCapT) * 100) }}%</span></div>
            <ProgressBar :value="combine.hopperT / combine.hopperCapT" tone="strong" :height="6" :marker="0.85" label="Заповнення бункера" />
            <span class="dim fs-xs">Поріг вивантаження 85%<template v-if="combine.status === 'unloading'"> · іде вивантаження</template></span>
          </div>
          <div class="bars__item">
            <div class="bars__row"><span class="muted">Паливо</span><span class="mono">{{ Math.round(unit.fuelPct) }}%</span></div>
            <ProgressBar :value="unit.fuelPct / 100" :height="6" label="Паливо" />
          </div>
        </div>
      </section>

      <!-- chart -->
      <section v-if="combine" class="panel">
        <div class="panel__head">
          <span class="label">Урожайність по проходах, т/га</span>
          <div class="seg" role="tablist" aria-label="Період">
            <button role="tab" :aria-selected="range === '2h'" @click="range = '2h'">2 год</button>
            <button role="tab" :aria-selected="range === 'shift'" @click="range = 'shift'">Зміна</button>
            <button role="tab" :aria-selected="range === 'field'" @click="range = 'field'">Поле</button>
          </div>
        </div>
        <div class="chart">
          <BarChart :values="combine.yieldHistory" :max="8" :target="6" label="Урожайність по проходах" unit="т/га" />
          <p class="dim fs-xs chart__note">Пунктир — план 6.0 т/га. Останній прохід виділено.</p>
        </div>
      </section>

      <!-- systems -->
      <section class="panel" :class="{ 'span-2': !combine }">
        <div class="panel__head"><span class="label">Системи та завдання</span></div>
        <template v-if="combine">
          <div class="kv"><span>Температура ОР</span><span class="mono">88 °C</span></div>
          <div class="kv"><span>Тиск гідросистеми</span><span class="mono">182 бар</span></div>
          <div class="kv"><span>Ширина жатки</span><span class="mono">{{ combine.headerM }} м</span></div>
          <div class="kv"><span>Зібрано сьогодні</span><span class="mono">{{ nf1(combine.harvestedHaToday) }} га · {{ nf1(combine.harvestedTToday) }} т</span></div>
          <div class="kv"><span>Наступне ТО</span><span class="mono" :class="{ 't-warning': combine.serviceInH < 50 }">через {{ combine.serviceInH }} мотогод</span></div>
          <div class="progress-block">
            <div class="bars__row"><span>Поле {{ fieldName(combine.fieldId) }} · прогрес</span><span class="mono">{{ Math.round(combine.fieldProgressPct) }}%</span></div>
            <ProgressBar :value="combine.fieldProgressPct / 100" tone="accent" label="Прогрес по полю" />
          </div>
        </template>
        <template v-else-if="tractor">
          <div class="kv"><span>Поле</span><span class="mono">{{ fieldName(tractor.fieldId) }}</span></div>
          <div class="kv"><span>Оператор</span><span>{{ tractor.operator }}</span></div>
          <div class="kv"><span>Останній пакет</span><span class="mono" :class="{ 't-warning': tractor.status === 'offline' }">{{ ago(tractor.lastSeen, store.now) }}</span></div>
          <div class="kv"><span>Координати</span><span class="mono">{{ lat }} N · {{ lng }} E</span></div>
        </template>
      </section>
    </div>
  </div>
  <div v-else class="unit-missing muted">Техніку «{{ id }}» не знайдено. <RouterLink to="/">До карти</RouterLink></div>
</template>

<style scoped>
.unit {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.unit__head {
  padding: 14px 20px;
  border-bottom: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}
.unit__glyph {
  width: 40px;
  height: 40px;
  border-radius: var(--r-lg);
  border: 1px solid var(--c-line-strong);
  display: flex;
  align-items: center;
  justify-content: center;
}
.unit__id {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.unit__name {
  display: flex;
  align-items: center;
  gap: 10px;
}
.unit__name h1 {
  margin: 0;
  font-size: var(--fs-xl);
  font-weight: 600;
}
.unit__switch {
  height: 32px;
  width: 190px;
  font-size: var(--fs-sm);
}
.unit__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.fs-sm {
  font-size: var(--fs-sm);
}
.fs-xs {
  font-size: var(--fs-xs);
}
.unit__grid {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 20px;
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 16px;
  align-content: start;
}
.span-2 {
  grid-column: span 2;
}
.cam-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.cam-head .seg > button {
  height: 26px;
}
.cam-panel {
  display: flex;
  flex-direction: column;
}
.cam {
  flex: 1;
  position: relative;
  min-height: 300px;
  background: var(--c-chrome);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 0 0 var(--r-lg) var(--r-lg);
}
.cam::before,
.cam::after {
  content: '';
  position: absolute;
  background: var(--c-line-soft);
}
.cam::before {
  left: 50%;
  top: 0;
  bottom: 0;
  width: 1px;
}
.cam::after {
  top: 50%;
  left: 0;
  right: 0;
  height: 1px;
}
.cam__empty {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--c-text-3);
  font-size: var(--fs-sm);
  background: var(--c-chrome);
  padding: 8px 12px;
}
.cam__tl,
.cam__tr,
.cam__bl {
  position: absolute;
  font-size: var(--fs-xs);
  color: var(--c-text-2);
}
.cam__tl {
  left: 12px;
  top: 12px;
}
.cam__tr {
  right: 12px;
  top: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--c-text);
}
.cam__tr i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-critical);
}
.cam__bl {
  left: 12px;
  bottom: 12px;
}
.kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: var(--c-line);
  border-bottom: 1px solid var(--c-line);
}
.kpis > div {
  background: var(--c-panel);
  padding: 12px 14px;
}
.kpis .label {
  font-size: 10px;
}
.kpi {
  font-size: 22px;
  margin-top: 4px;
}
.kpi small {
  font-size: var(--fs-sm);
  color: var(--c-text-3);
}
.kpi--text {
  font-size: var(--fs-md);
}
.bars {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: var(--fs-sm);
}
.bars__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bars__row {
  display: flex;
  justify-content: space-between;
}
.chart {
  padding: 18px 14px 10px;
}
.chart__note {
  margin: 10px 0 0 28px;
}
.progress-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-top: 1px solid var(--c-line);
  font-size: var(--fs-sm);
}
.unit-missing {
  padding: 40px;
}
</style>
