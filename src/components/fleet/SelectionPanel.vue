<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  IconAntennaBars3,
  IconAntennaBars5,
  IconArrowUpRight,
  IconChevronsRight,
  IconHomeMove,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconRoute,
  IconTarget,
} from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { compass, fieldName, mmss, nf1, swarmStatusTag, unitStatusText } from '@/lib/format'
import ProgressBar from '@/components/ui/ProgressBar.vue'

defineEmits<{ collapse: [] }>()
const store = useOpsStore()
const router = useRouter()

const swarm = computed(() => store.selectedSwarm)
const unit = computed(() => store.selectedUnit)
const drones = computed(() => (swarm.value ? store.dronesOf(swarm.value) : []))
const progress = computed(() => (swarm.value ? store.swarmProgress(swarm.value) : null))
const mission = computed(() => swarm.value?.mission)
const flying = computed(() => swarm.value && ['spraying', 'paused', 'hover'].includes(swarm.value.status))
const MAX_WIND = 5
</script>

<template>
  <aside class="sel" aria-label="Виділений об'єкт">
    <!-- ── SWARM ───────────────────────────── -->
    <template v-if="swarm">
      <div class="sel__head">
        <div class="sel__top"><span class="label">Виділено · рій</span><button class="icon-btn collapse-btn" aria-label="Згорнути панель виділеного" title="Згорнути" @click="$emit('collapse')"><IconChevronsRight :size="15" /></button></div>
        <div class="sel__title">
          <h2>{{ swarm.name }}</h2>
          <span class="mono muted">{{ mission?.id ?? swarm.id }}</span>
          <span class="grow"></span>
          <span class="tag" :class="`tag--${swarmStatusTag[swarm.status].tone}`">{{ swarmStatusTag[swarm.status].text }}</span>
        </div>
        <p v-if="mission" class="sel__desc">
          {{ mission.params.product }} · {{ fieldName(mission.params.fieldId) }} · формація «{{ swarm.formation }}»
        </p>
        <p v-else class="sel__desc">Без активної місії · {{ swarm.droneIds.length }} бортів · {{ store.base.name }}</p>

        <template v-if="mission && progress">
          <div class="sel__prog">
            <span class="mono"><b>{{ nf1(progress.doneHa) }}</b> <span class="dim">/ {{ nf1(progress.totalHa) }} га</span></span>
            <span class="mono t-accent">{{ Math.round(progress.pct * 100) }}%</span>
          </div>
          <ProgressBar :value="progress.pct" tone="accent" label="Прогрес місії" />
          <div class="kpi-grid kpi-3">
            <div><div class="label">До кінця</div><div class="mono kpi">{{ mmss(progress.etaMin) }}</div></div>
            <div><div class="label">Норма</div><div class="mono kpi">{{ mission.params.rateLHa }} л/га</div></div>
            <div><div class="label">Розчин</div><div class="mono kpi">{{ Math.round(progress.usedL) }} л</div></div>
          </div>
        </template>
      </div>

      <div class="sel__body">
        <table class="dt">
          <thead>
            <tr class="label">
              <th>Борт</th><th>АКБ</th><th>Бак</th><th>Вис.</th><th><span class="sr-only">Зв'язок</span></th>
            </tr>
          </thead>
          <tbody class="mono">
            <tr v-for="d in drones" :key="d.id" :class="{ warn: d.batteryPct < 35 }">
              <td>{{ d.id }}</td>
              <td>
                <span class="cell-bar"><ProgressBar :value="d.batteryPct / 100" :tone="d.batteryPct < 35 ? 'warning' : 'neutral'" :height="3" /><span :class="{ 't-warning': d.batteryPct < 35 }">{{ Math.round(d.batteryPct) }}</span></span>
              </td>
              <td>
                <span class="cell-bar"><ProgressBar :value="d.tankL / d.tankCapL" :height="3" /><span>{{ Math.round((d.tankL / d.tankCapL) * 100) }}</span></span>
              </td>
              <td>{{ d.altM.toFixed(1) }}</td>
              <td class="muted">
                <IconAntennaBars5 v-if="d.linkDbm > -68" :size="14" :aria-label="`${d.linkDbm} dBm`" />
                <IconAntennaBars3 v-else :size="14" :aria-label="`${d.linkDbm} dBm`" />
              </td>
            </tr>
          </tbody>
        </table>

        <div class="sel__limits">
          <span class="label">Обмеження місії</span>
          <div class="kv0"><span class="muted">Вітер, макс.</span><span class="mono" :class="{ 't-warning': store.weather.windMs > MAX_WIND * 0.85 }">{{ store.weather.windMs.toFixed(1) }} / {{ MAX_WIND.toFixed(1) }} м/с · {{ compass(store.weather.windDirDeg) }}</span></div>
          <div class="kv0"><span class="muted">Пориви</span><span class="mono">{{ store.weather.gustMs.toFixed(1) }} м/с</span></div>
          <div class="kv0"><span class="muted">Буфер до NFZ</span><span class="mono">{{ store.zones[0].bufferM }} м</span></div>
          <div v-if="mission" class="kv0"><span class="muted">Висота / швидкість</span><span class="mono">{{ mission.params.altitudeM }} м · {{ mission.params.speedKmh }} км/год</span></div>
        </div>
      </div>

      <div class="sel__actions">
        <template v-if="flying">
          <button v-if="swarm.status === 'spraying'" class="btn" @click="store.pauseSwarm(swarm.id)"><IconPlayerPause :size="16" /> Пауза</button>
          <button v-else class="btn" @click="store.resumeSwarm(swarm.id)"><IconPlayerPlay :size="16" /> Продовжити</button>
          <button class="btn" :disabled="swarm.status === 'hover'" @click="store.hoverSwarm(swarm.id)"><IconTarget :size="16" /> Зависнути</button>
          <button class="btn btn--primary span-2" @click="store.rtbSwarm(swarm.id)"><IconHomeMove :size="16" stroke="2" /> Повернути на базу</button>
        </template>
        <p v-else-if="swarm.status === 'estop'" class="span-2 locked muted">Команди заблоковано до зняття аварійної зупинки.</p>
        <template v-else>
          <button
            class="btn btn--primary span-2"
            :disabled="swarm.status !== 'ready' && swarm.status !== 'charging'"
            @click="router.push({ name: 'mission-new', query: { swarm: swarm.id } })"
          >
            <IconRoute :size="16" stroke="2" /> Призначити місію
          </button>
        </template>
      </div>
    </template>

    <!-- ── GROUND UNIT ─────────────────────── -->
    <template v-else-if="unit">
      <div class="sel__head">
        <div class="sel__top"><span class="label">Виділено · {{ unit.kind === 'combine' ? 'комбайн' : 'трактор' }}</span><button class="icon-btn collapse-btn" aria-label="Згорнути панель виділеного" title="Згорнути" @click="$emit('collapse')"><IconChevronsRight :size="15" /></button></div>
        <div class="sel__title">
          <h2>{{ unit.name }}</h2>
          <span class="grow"></span>
          <span class="tag" :class="{ 'tag--warning': unit.status === 'offline', 'tag--critical': unit.status === 'estop' }">{{ unitStatusText[unit.status].toUpperCase() }}</span>
        </div>
        <p class="sel__desc">{{ unit.task }}</p>
      </div>
      <div class="sel__body">
        <div class="kv"><span>Швидкість</span><span class="mono">{{ nf1(unit.speedKmh) }} км/год</span></div>
        <div class="kv"><span>Курс</span><span class="mono">{{ Math.round(unit.headingDeg) }}°</span></div>
        <div class="kv"><span>Паливо</span><span class="mono">{{ Math.round(unit.kind === 'drone' ? 0 : unit.fuelPct) }}%</span></div>
        <div v-if="unit.kind === 'combine'" class="kv"><span>Бункер</span><span class="mono">{{ nf1(unit.hopperT) }} / {{ nf1(unit.hopperCapT) }} т</span></div>
        <div v-if="unit.kind === 'combine'" class="kv"><span>Урожайність</span><span class="mono">{{ nf1(unit.yieldTHa) }} т/га</span></div>
        <div v-if="unit.kind === 'tractor'" class="kv"><span>Агрегат</span><span>{{ unit.implement }}</span></div>
        <div v-if="unit.kind !== 'drone'" class="kv"><span>Оператор</span><span>{{ unit.operator }}</span></div>
        <div class="kv"><span>Зв'язок</span><span class="mono" :class="{ 't-warning': unit.status === 'offline' }">{{ unit.linkDbm }} dBm</span></div>
      </div>
      <div class="sel__actions">
        <button class="btn" :disabled="unit.status === 'offline' || unit.status === 'idle'" @click="store.stopUnit(unit.id)"><IconPlayerStop :size="16" /> Зупинити</button>
        <RouterLink class="btn" :to="`/units/${unit.id}`"><IconArrowUpRight :size="16" /> Картка</RouterLink>
      </div>
    </template>

    <div v-else class="sel__empty muted">
      <div class="sel__top"><span class="label">Виділено</span><button class="icon-btn collapse-btn" aria-label="Згорнути панель виділеного" title="Згорнути" @click="$emit('collapse')"><IconChevronsRight :size="15" /></button></div>
      Виберіть рій або техніку на карті чи у списку флоту.
    </div>
  </aside>
</template>

<style scoped>
.sel {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.sel__head {
  padding: 14px 16px;
  border-bottom: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sel__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -4px -4px -4px 0;
}
.sel__title {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.sel__title h2 {
  margin: 0;
  font-size: var(--fs-xl);
  font-weight: 600;
}
.sel__title .mono {
  font-size: var(--fs-sm);
}
.sel__desc {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--c-text-2);
}
.sel__prog {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-sm);
  margin-bottom: -4px;
}
.sel__prog b {
  font-weight: 400;
}
.kpi-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.kpi-3 .label {
  font-size: 10px;
}
.kpi {
  font-size: 15px;
  margin-top: 2px;
}
.sel__body {
  flex: 1;
  overflow: auto;
  padding: 10px 0;
}
.dt {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-sm);
}
.dt th {
  text-align: left;
  font-weight: 500;
  padding: 0 8px 6px;
}
.dt th:first-child,
.dt td:first-child {
  padding-left: 16px;
}
.dt th:last-child,
.dt td:last-child {
  padding-right: 16px;
  width: 30px;
}
.dt td {
  padding: 7px 8px;
  border-top: 1px solid var(--c-line-soft);
  vertical-align: middle;
}
.dt tr.warn td {
  background: var(--c-warning-bg);
}
.cell-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}
.cell-bar > :first-child {
  flex: 1;
  min-width: 28px;
}
.cell-bar > span:last-child {
  width: 22px;
  text-align: right;
}
.sel__limits {
  padding: 16px 16px 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--fs-sm);
}
.kv0 {
  display: flex;
  justify-content: space-between;
}
.sel__actions {
  padding: 12px 16px;
  border-top: 1px solid var(--c-line);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.span-2 {
  grid-column: span 2;
}
.locked {
  margin: 0;
  font-size: var(--fs-sm);
  padding: 8px 0;
}
.sel__empty {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  font-size: var(--fs-sm);
}
</style>
