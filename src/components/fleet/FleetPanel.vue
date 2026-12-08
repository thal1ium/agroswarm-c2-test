<script setup lang="ts">
import { computed, ref } from 'vue'
import { IconAlertTriangle, IconChevronsLeft, IconDrone, IconSearch, IconTractor, IconWheat } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { ago, nf1, swarmStatusTag, unitStatusText, fieldName } from '@/lib/format'
import ProgressBar from '@/components/ui/ProgressBar.vue'
import type { Combine, Tractor, Unit } from '@/types'

defineEmits<{ collapse: [] }>()
const store = useOpsStore()
const q = ref('')
const tab = ref<'all' | 'drone' | 'tractor' | 'combine'>('all')
const tabs = [
  { id: 'all', label: 'Усі' },
  { id: 'drone', label: 'Дрони' },
  { id: 'tractor', label: 'Трактори' },
  { id: 'combine', label: 'Комбайни' },
] as const

const match = (...parts: (string | undefined)[]) => {
  const s = q.value.trim().toLowerCase()
  return !s || parts.some((p) => p?.toLowerCase().includes(s))
}

const swarms = computed(() =>
  store.swarms.filter((s) => match(s.name, s.id, s.mission?.params.fieldId && fieldName(s.mission.params.fieldId), ...s.droneIds)),
)
const tractors = computed(() => (store.tractors as Tractor[]).filter((t) => match(t.name, t.task, fieldName(t.fieldId))))
const combines = computed(() => store.combines.filter((c) => match(c.name, c.task, fieldName(c.fieldId))))
const show = (k: typeof tab.value) => tab.value === 'all' || tab.value === k

const isSel = (type: 'swarm' | 'unit', id: string) => store.selection?.type === type && store.selection.id === id
const dot = (u: Unit) => (u.status === 'working' || u.status === 'transit' || u.status === 'unloading' ? 'on' : u.status === 'offline' ? 'lost' : 'off')
const airborne = (id: string) => store.dronesOf(store.swarmById.get(id)!).filter((d) => ['working', 'hover', 'paused', 'rtb'].includes(d.status)).length

function swarmLine(id: string) {
  const s = store.swarmById.get(id)!
  if (s.mission && s.status !== 'rtb') {
    const p = store.swarmProgress(s)
    return { left: `${s.mission.params.product.split(' · ')[0]} · ${fieldName(s.mission.params.fieldId)}`, right: `${Math.round((p?.pct ?? 0) * 100)}%`, pct: p?.pct }
  }
  if (s.status === 'estop') return { left: 'Аварійна зупинка', right: '' }
  const ds = store.dronesOf(s)
  const minBat = Math.min(...ds.map((d) => d.batteryPct))
  if (s.status === 'rtb') return { left: 'Повернення на базу', right: `АКБ мін. ${Math.round(minBat)}%` }
  if (s.status === 'charging') return { left: `${store.base.name} · заряджання`, right: `АКБ мін. ${Math.round(minBat)}%` }
  return { left: `${store.base.name} · готовий до місії`, right: '' }
}

function tractorMeta(t: Tractor) {
  if (t.status === 'offline') return `останній пакет ${ago(t.lastSeen, store.now)}`
  return `${nf1(t.speedKmh)} км/год · паливо ${Math.round(t.fuelPct)}%`
}
function combineMeta(c: Combine) {
  if (c.status === 'maintenance' || c.task.startsWith('ТО')) return 'заміна ножів · до 16:00'
  return `бункер ${Math.round((c.hopperT / c.hopperCapT) * 100)}% · ${nf1(c.yieldTHa)} т/га`
}
</script>

<template>
  <aside class="fleet" aria-label="Флот">
    <div class="fleet__head">
      <div class="fleet__title">
        <span>Флот</span>
        <span class="mono dim grow">{{ store.units.length }} од. · {{ store.onlineCount }} онлайн</span>
        <button class="icon-btn collapse-btn" aria-label="Згорнути панель флоту" title="Згорнути" @click="$emit('collapse')"><IconChevronsLeft :size="15" /></button>
      </div>
      <label class="field__box fleet__search">
        <IconSearch :size="15" class="dim" />
        <input v-model="q" aria-label="Пошук техніки" placeholder="Пошук: ID, поле, завдання" />
      </label>
      <div class="seg" role="tablist" aria-label="Тип техніки">
        <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
      </div>
    </div>

    <div class="fleet__list">
      <template v-if="show('drone')">
        <div class="label fleet__sec"><span>Рої дронів</span><span class="mono">{{ store.drones.filter((d) => d.status !== 'offline').length }} / {{ store.drones.length }}</span></div>
        <button
          v-for="s in swarms"
          :key="s.id"
          class="row swarm"
          :class="{ 'is-selected': isSel('swarm', s.id) }"
          @click="store.select({ type: 'swarm', id: s.id })"
        >
          <span class="row__top">
            <IconDrone :size="16" :class="isSel('swarm', s.id) ? 't-accent' : 'muted'" />
            <b>{{ s.name }}</b>
            <span class="mono dim fs-xs">{{ airborne(s.id) }}/{{ s.droneIds.length }} у повітрі</span>
            <span class="grow"></span>
            <span class="tag" :class="`tag--${swarmStatusTag[s.status].tone}`">{{ swarmStatusTag[s.status].text }}</span>
          </span>
          <span class="row__sub">
            <span>{{ swarmLine(s.id).left }}</span><span class="mono strong">{{ swarmLine(s.id).right }}</span>
          </span>
          <ProgressBar v-if="swarmLine(s.id).pct !== undefined" :value="swarmLine(s.id).pct!" :tone="s.status === 'spraying' ? 'accent' : 'neutral'" :height="3" />
        </button>
      </template>

      <template v-if="show('tractor')">
        <div class="label fleet__sec"><span>Трактори</span><span class="mono">{{ tractors.filter((t) => t.status !== 'offline').length }} / {{ tractors.length }}</span></div>
        <button v-for="t in tractors" :key="t.id" class="row unit" :class="{ 'is-selected': isSel('unit', t.id) }" @click="store.select({ type: 'unit', id: t.id })">
          <IconTractor :size="16" class="muted" />
          <span class="grow">
            <span class="unit__name">{{ t.name }} <span class="dim">· {{ t.task }}</span></span>
            <span class="mono fs-xs" :class="t.status === 'offline' ? 't-warning' : 'dim'">{{ tractorMeta(t) }}</span>
          </span>
          <IconAlertTriangle v-if="dot(t) === 'lost'" :size="15" class="t-warning" :aria-label="unitStatusText[t.status]" />
          <span v-else class="dot" :data-on="dot(t) === 'on'" :aria-label="unitStatusText[t.status]"></span>
        </button>
      </template>

      <template v-if="show('combine')">
        <div class="label fleet__sec"><span>Комбайни</span><span class="mono">{{ combines.filter((c) => c.status !== 'maintenance').length }} / {{ combines.length }}</span></div>
        <button v-for="c in combines" :key="c.id" class="row unit" :class="{ 'is-selected': isSel('unit', c.id) }" @click="store.select({ type: 'unit', id: c.id })">
          <IconWheat :size="16" class="muted" />
          <span class="grow">
            <span class="unit__name">{{ c.name }} <span class="dim">· {{ c.task }}</span></span>
            <span class="mono dim fs-xs">{{ combineMeta(c) }}</span>
          </span>
          <span class="dot" :data-on="dot(c) === 'on'" :aria-label="unitStatusText[c.status]"></span>
        </button>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.fleet {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.fleet__head {
  padding: 14px 14px 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-bottom: 1px solid var(--c-line);
}
.fleet__title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
  font-size: var(--fs-lg);
}
.fleet__title .mono {
  font-weight: 400;
  font-size: var(--fs-xs);
}
.fleet__search {
  height: 32px;
  border-color: var(--c-line);
}
.fleet__list {
  flex: 1;
  overflow: auto;
  padding-bottom: 12px;
}
.fleet__sec {
  display: flex;
  justify-content: space-between;
  padding: 14px 14px 6px;
}
.row {
  width: 100%;
  display: flex;
  border: 0;
  border-top: 1px solid var(--c-line-soft);
  border-left: 3px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--c-text);
  transition: background var(--dur-fast);
}
.row:hover {
  background: var(--c-hover);
}
.row.is-selected {
  background: var(--c-hover);
  border-left-color: var(--c-accent);
}
.swarm {
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px 10px 11px;
}
.row__top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.row__top b {
  font-weight: 600;
}
.row__sub {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-sm);
  color: var(--c-text-2);
}
.strong {
  color: var(--c-text);
}
.fs-xs {
  font-size: var(--fs-xs);
}
.unit {
  align-items: center;
  gap: 10px;
  padding: 9px 14px 9px 11px;
}
.unit .grow {
  display: flex;
  flex-direction: column;
}
.unit__name {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.unit__name .dim {
  font-weight: 400;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1.5px solid var(--c-text-3);
  flex: none;
}
.dot[data-on='true'] {
  border-color: var(--c-text-2);
  background: var(--c-text-2);
}
</style>
