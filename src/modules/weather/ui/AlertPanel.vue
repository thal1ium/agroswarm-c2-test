<script setup lang="ts">
import { computed } from 'vue'
import { IconCheck, IconChevronsRight, IconFocusCentered, IconHomeMove, IconX } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { fieldName } from '@/lib/format'
import { useWeatherStore } from '../store'
import { PHENOMENON_LABEL, stormShort, stormTitle } from '../presets'
import { rescheduleAtMin } from '../engine/impact'
import type { Action, Impact } from '../types'
import { etaSpreadMin, PRESSURE_HPA, categoryOf } from '../engine/track'
import { intensity } from '../engine/storm'
import { dist } from '../engine/geometry'
import { sectorCenter } from '../context'
import { countsText, impactCounts } from '../stormEvents'
import { CATEGORY_COLORS, categoryInk } from '../map/palettes'
import { LEVEL_TEXT, STORM_ICON, arrow, compass8, countdown, etaText, statusText } from './labels'

const ops = useOpsStore()
const ws = useWeatherStore()

const a = computed(() => ws.focus)
const storm = computed(() => (a.value ? ws.stormById.get(a.value.stormId) : undefined))
const alerting = computed(() => ws.assessments.filter((x) => x.level !== 'none'))
/** moments of this storm keep the label frozen when the storm appeared (no drift at ×8/×20) */
const at = (min: number) => ws.labelIn(a.value?.stormId ?? 'live', min)

const sources = computed(() => {
  const set = new Set(storm.value?.phenomena.map((p) => p.source))
  return [...set].slice(0, 2).join(' + ')
})

const metrics = computed(() => {
  const s = storm.value
  const x = a.value
  if (!s || !x) return []
  const first = x.fieldWindows[0]
  const main = s.phenomena[0].kind === 'lightning' ? s.phenomena[1] ?? s.phenomena[0] : s.phenomena[0]
  if (s.type === 'hurricane') {
    const w = s.windMs * intensity(s, ws.simNow)
    return [
      { label: 'Вітер макс.', value: `${Math.round(w)} м/с` },
      { label: 'Тиск', value: `${PRESSURE_HPA[categoryOf(s.type, w).level]} гПа` },
      { label: 'Радіус', value: '120 км' },
    ]
  }
  return [
    { label: first ? `Фронт · ${first.name}` : 'Фронт · сектор', value: first ? (first.window.from < 0.5 ? 'зараз' : `${at(first.window.from)} ±${etaSpreadMin(s, first.window.from)}`) : '—' },
    { label: 'Пориви', value: `${Math.round(s.windMs)} м/с` },
    { label: PHENOMENON_LABEL[main.kind], value: `${Math.round(main.prob * 100)}%` },
  ]
})

/** Category, mock-pressure and life-trend line under the title (W5). */
const meta = computed(() => {
  const s = storm.value
  if (!s) return ''
  const w = s.windMs * intensity(s, ws.simNow)
  const c = categoryOf(s.type, w, s.ef)
  const cat = c.scale === 'ss' ? (c.level ? `кат. ${c.label} · ` : 'тропічний шторм · ') : c.scale === 'bft' ? `Бофорт ${c.label} · ` : ''
  const ft = ws.forecasts.get(s.id)
  const next = ft?.points[1]?.windMs
  const trend = next === undefined ? '' : next > w * 1.03 ? ' · посилюється' : next < w * 0.97 ? ' · слабшає' : ''
  const first = a.value?.fieldWindows[0]
  const eta = s.type === 'hurricane' && first ? ` · фронт ${first.window.from < 0.5 ? 'зараз' : at(first.window.from)} ±${etaSpreadMin(s, first.window.from)} хв` : ''
  return `${cat}${arrow(s.headingDeg)} ${compass8(s.headingDeg)} ${Math.round(s.speedMs * 3.6)} км/год${trend}${eta}`
})

/** «Прогноз треку» rows: time · category · wind · distance to the sector. */
const trackRows = computed(() => {
  const s = storm.value
  const ft = s && ws.forecasts.get(s.id)
  if (!s || !ft || ft.points.length < 2) return []
  const sc = sectorCenter(ops)
  const colors = CATEGORY_COLORS[ws.mode.palette]
  return ft.points.map((p, k) => {
    const c = categoryOf(s.type, p.windMs, s.ef)
    const color = c.scale === 'dot' ? '#F0F2F5' : colors[Math.min(5, c.level)]
    return {
      key: p.tMin,
      time: k === 0 ? 'зараз' : at(p.tMin),
      label: c.label,
      dot: c.scale === 'dot',
      color,
      ink: categoryInk(color),
      wind: `${Math.round(p.windMs)} м/с`,
      km: `${Math.round(dist(p.pos, sc) / 1000)} км`,
      hits: p.hits,
    }
  })
})

/** The airborne swarm the decision is about. */
const decision = computed(() => {
  const i = a.value?.impacts.find((x) => x.target.kind === 'air' && (x.level === 'warning' || x.level === 'critical'))
  if (!i) return null
  const t = i.target
  const ret = Math.ceil(t.returnMin ?? 0)
  const left = Math.round(t.missionLeftMin ?? 0)
  const by = i.decideByMin ?? 0
  return { i, ret, left, by, late: i.level === 'critical' || by <= 0 }
})

function context(i: Impact): string {
  const t = i.target
  if (t.kind === 'rtb') return `RTB · до бази ${Math.ceil(t.returnMin ?? 0)} хв`
  return t.context
}

function stClass(i: Impact): string {
  const st = statusText(i)
  if (st.tag) return `tag tag--${st.tone}`
  return st.tone === 'dim' ? 'muted' : `t-${st.tone}`
}

const counts = computed(() => {
  const c = impactCounts(a.value)
  return countsText(c.objects, c.conflicts, c.atRisk).replace(/^зачіпає /, '')
})

const actions = computed(() => (a.value ? a.value.actions.filter((x) => !ws.isDone(a.value!.stormId, x)) : []))
const primary = computed(() => actions.value.find((x) => x.primary) ?? actions.value[0])
const secondary = computed(() => actions.value.filter((x) => x !== primary.value).slice(0, 2))

function shortLabel(x: Action): string {
  const name = ops.sourceName(x.targetId)
  switch (x.kind) {
    case 'shelter':
      return `Укрити ${name}`
    case 'reschedule': {
      const m = a.value ? rescheduleAtMin(a.value, x.targetId) : undefined
      return m !== undefined ? `${fieldName(x.targetId)} → ${at(m)}` : x.label
    }
    case 'stop':
      return `${name}: стоп`
    case 'pause':
      return `Пауза ${name}`
    case 'rtb':
      return `${name} на базу`
  }
}

function primaryNote(x: Action): string {
  if (x.kind === 'rtb' && decision.value?.i.target.id === x.targetId) {
    const d = decision.value
    const spare = Math.floor(d.i.etaMin - (d.i.target.returnMin ?? 0))
    return `повернення ${d.ret} хв · запас ${Math.max(0, spare)} хв`
  }
  return x.deadlineMin !== undefined ? `до ${at(Math.max(0, x.deadlineMin))}` : x.note
}

function run(x: Action) {
  if (a.value) ws.runAction(a.value.stormId, x)
}
const showStorm = () => ws.flyNonce++

// ── folded card (pill) ──────────────────────────────────────
const pill = computed(() => {
  const s = storm.value
  const x = a.value
  if (!s || !x) return null
  const d = decision.value
  const eta = x.impacts[0]?.etaMin ?? x.sectorWindow?.from
  return {
    icon: STORM_ICON[s.type],
    title: `${s.id} · ${s.name ? `${stormShort(s.type)} «${s.name}»` : stormShort(s.type, s.ef)}`,
    figure: d && d.by > 0 ? `рішення до ${at(d.by)} · ${countdown(d.by)}` : eta !== undefined ? (eta < 0.5 ? 'фронт зараз' : `фронт через ${Math.round(eta)} хв`) : '',
  }
})
/**
 * Where the pill goes: under the core's collapsed selection pill, left of the open
 * selection panel, or in the corner. Read from the stage DOM (refreshed with the clock).
 */
const pillPos = computed(() => {
  void ops.now
  if (typeof document === 'undefined') return { top: '12px', right: '12px' }
  // keep clear of the map's zoom column (32 px + gap), which sits at the same height
  if (document.querySelector('.ops .pill--right')) return { top: `${12 + 40 + 8}px`, right: `${12 + 44}px` }
  if (document.querySelector('.ops .float--right')) return { top: '12px', right: `${12 + 320 + 12 + 44}px` }
  return { top: '12px', right: `${12 + 44}px` }
})
</script>

<template>
  <Transition name="wx-panel">
    <aside v-if="ws.panelOpen && a && storm && !ws.panelCollapsed" class="wxp glass" aria-label="Метеотривога">
      <div class="wxp__head">
        <div class="wxp__top">
          <span class="label wx-level" :data-level="a.level">{{ a.level === 'info' ? 'Метеопрогноз' : `Метеотривога · ${LEVEL_TEXT[a.level]}` }}</span>
          <span class="grow"></span>
          <button class="icon-btn collapse-btn" aria-label="Показати шторм на карті" title="Показати шторм" @click="showStorm"><IconFocusCentered :size="15" /></button>
          <button class="icon-btn collapse-btn" aria-label="Згорнути панель тривоги" title="Згорнути" @click="ws.panelCollapsed = true"><IconChevronsRight :size="15" /></button>
          <button class="icon-btn collapse-btn" aria-label="Закрити панель тривоги" title="Закрити" @click="ws.panelOpen = false"><IconX :size="15" /></button>
        </div>
        <div v-if="alerting.length > 1" class="seg wxp__storms" role="tablist" aria-label="Шторми">
          <button
            v-for="x in alerting"
            :key="x.stormId"
            role="tab"
            class="mono"
            :aria-selected="x.stormId === a.stormId"
            @click="ws.selectedStormId = x.stormId"
          >
            {{ x.stormId }}
          </button>
        </div>
        <h2 class="wxp__title">
          {{ storm.name ? `${stormTitle(storm.type, storm.ef)} «${storm.name}»` : stormTitle(storm.type, storm.ef) }}
          <span v-if="storm.name" class="mono muted wxp__id">{{ storm.id }}</span>
        </h2>
        <div class="mono muted wxp__meta">{{ storm.name ? '' : `${storm.id} · ` }}{{ meta }} · {{ sources }}</div>
        <div class="kpi-grid wxp__kpi">
          <div v-for="m in metrics" :key="m.label"><div class="label">{{ m.label }}</div><div class="mono">{{ m.value }}</div></div>
        </div>
      </div>

      <div v-if="decision" class="wx-decision wxp__decision" :data-level="decision.late ? 'critical' : 'warning'">
        <div class="grow">
          <template v-if="decision.late">
            <b>{{ decision.i.target.name }}</b> не встигає: фронт через <span class="mono">{{ etaText(decision.i.etaMin) }}</span>, повернення
            <span class="mono">{{ decision.ret }} хв</span>. Повертати негайно.
          </template>
          <template v-else-if="decision.left > decision.i.etaMin">
            <b>{{ decision.i.target.name }}</b> не встигне: місії ще <span class="mono">{{ decision.left }} хв</span>, повернення
            <span class="mono">{{ decision.ret }} хв</span>. Рішення до <span class="mono">{{ at(decision.by) }}</span>.
          </template>
          <template v-else>
            <b>{{ decision.i.target.name }}</b> у повітрі, фронт через <span class="mono">{{ etaText(decision.i.etaMin) }}</span>. Рішення до
            <span class="mono">{{ at(decision.by) }}</span>.
          </template>
        </div>
        <div class="wx-decision__left">
          <span class="label">Лишилось</span>
          <span class="mono">{{ countdown(decision.by) }}</span>
        </div>
      </div>

      <div class="wxp__scroll">
      <div class="wxp__sub wxp__th"><span class="label">Вплив на техніку</span><span class="dim wxp__thr">{{ counts }}</span></div>
      <div class="wxp__impacts">
        <div v-for="i in a.impacts" :key="i.target.id" class="wxp__row" :data-level="i.level">
          <span class="wxp__name"><b>{{ i.target.name }}</b> <span class="muted">· {{ context(i) }}</span></span>
          <span class="mono wxp__eta">{{ etaText(i.etaMin) }}</span>
          <span class="wxp__st" :class="stClass(i)">{{ statusText(i).text }}</span>
        </div>
        <p v-if="!a.impacts.length" class="muted wxp__empty">
          Техніку не зачеплено. {{ a.sectorWindow ? `Фронт біля сектора ${a.sectorWindow.from < 0.5 ? 'зараз' : 'о ' + at(a.sectorWindow.from)}.` : '' }}
        </p>
      </div>

      <template v-if="trackRows.length">
        <div class="wxp__sub wxp__th"><span class="label">Прогноз треку</span><span class="label wxp__thr">кат. · вітер · до сектора</span></div>
        <div class="wxp__track">
          <div v-for="r in trackRows" :key="r.key" class="wxp__trow" :data-hits="r.hits">
            <span class="mono" :class="r.key === 0 ? '' : 'muted'">{{ r.time }}</span>
            <span class="wxp__badge mono" :data-dot="r.dot" :data-hits="r.hits" :style="{ background: r.color, color: r.ink }">{{ r.label }}</span>
            <span class="mono wxp__r">{{ r.wind }}</span>
            <span class="mono wxp__r" :class="r.hits ? 't-critical' : 'muted'">{{ r.km }}</span>
          </div>
        </div>
      </template>
      </div>

      <div class="wxp__foot">
        <span class="label">Рекомендовані дії</span>
        <button v-if="primary" class="btn btn--primary wxp__primary" @click="run(primary)">
          <span class="wxp__pl"><IconHomeMove v-if="primary.kind === 'rtb'" :size="16" stroke="2" />{{ primary.label }}</span>
          <span class="mono wxp__pn">{{ primaryNote(primary) }}</span>
        </button>
        <p v-else class="muted wxp__empty"><IconCheck :size="14" /> Усі рекомендовані дії виконано</p>
        <div v-if="secondary.length" class="wxp__sec">
          <button v-for="x in secondary" :key="x.id" class="btn btn--sm" :title="x.label" @click="run(x)">{{ shortLabel(x) }}</button>
        </div>
        <label class="wx-switch">
          <input v-model="ws.autoProtect" type="checkbox" />
          <span>Автозахист</span>
          <span class="dim">· рої на базу при критичній</span>
        </label>
      </div>
    </aside>
  </Transition>
  <button
    v-if="ws.panelOpen && a && storm && ws.panelCollapsed && pill"
    class="wxp-pill glass"
    :style="pillPos"
    :aria-label="`Розгорнути метеотривогу ${pill.title}`"
    @click="ws.panelCollapsed = false"
  >
    <component :is="pill.icon" :size="16" class="wx-level" :data-level="a.level" />
    <b>{{ pill.title }}</b>
    <span class="mono wx-level" :data-level="a.level">{{ pill.figure }}</span>
  </button>
</template>

<style scoped>
.wxp-pill {
  position: absolute;
  z-index: 4;
  height: 40px;
  max-width: 420px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  color: var(--c-text);
  font-size: var(--fs-sm);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color var(--dur-fast);
}
.wxp-pill:hover {
  border-color: rgb(255 255 255 / 0.16);
}
.wxp-pill b {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wxp {
  position: absolute;
  z-index: 4;
  top: var(--glass-gap);
  right: var(--glass-gap);
  bottom: var(--glass-gap);
  width: 320px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.wxp__head {
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wxp__top {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: -4px -4px -2px 0;
}
.wxp__storms > button {
  flex: none;
  height: 24px;
  font-size: var(--fs-xs);
}
.wxp__title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
}
.wxp__meta {
  font-size: var(--fs-xs);
}
.wxp__kpi {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.wxp__kpi .label {
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wxp__kpi .mono {
  font-size: 15px;
  margin-top: 2px;
}
.wxp__decision {
  margin: 12px 16px 0;
}
.wxp__decision b {
  font-weight: 600;
}
.wxp__sub {
  padding: 12px 16px 4px;
}
.wxp__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.wxp__impacts {
  font-size: var(--fs-sm);
}
.wxp__id {
  font-size: var(--fs-sm);
  font-weight: 400;
  margin-left: 4px;
}
.wxp__th {
  display: flex;
  justify-content: space-between;
}
.wxp__thr {
  font-size: 10px;
}
.wxp__track {
  font-size: var(--fs-sm);
  padding-bottom: 8px;
}
.wxp__trow {
  display: grid;
  grid-template-columns: 1fr 30px 56px 56px;
  gap: 8px;
  align-items: center;
  padding: 4px 16px;
}
.wxp__trow + .wxp__trow {
  border-top: 1px solid var(--c-line-soft);
}
.wxp__trow[data-hits='true'] {
  background: var(--wx-critical-bg);
}
.wxp__r {
  text-align: right;
}
.wxp__badge {
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 9px;
  font-weight: 600;
}
.wxp__badge[data-dot='true'] {
  width: 8px;
  height: 8px;
  margin-left: 7px;
}
.wxp__badge[data-hits='true'] {
  outline: 2px solid var(--c-critical);
  outline-offset: 1px;
}
.wxp__row {
  display: grid;
  grid-template-columns: 1fr 40px 76px;
  gap: 8px;
  align-items: center;
  padding: 6px 16px;
}
.wxp__row + .wxp__row {
  border-top: 1px solid var(--c-line-soft);
}
.wxp__row[data-level='warning'] {
  background: var(--c-warning-bg);
}
.wxp__row[data-level='critical'] {
  background: var(--wx-critical-bg);
}
.wxp__name {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wxp__name b {
  font-weight: 600;
}
.wxp__eta {
  text-align: right;
}
.wxp__st {
  justify-self: end;
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.wxp__empty {
  margin: 0;
  padding: 6px 16px;
  font-size: var(--fs-sm);
  display: flex;
  align-items: center;
  gap: 6px;
}
.wxp__foot {
  padding: 12px 16px 14px;
  border-top: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wxp__foot .wxp__empty {
  padding: 0;
}
.wxp__primary {
  height: 44px;
  flex-direction: column;
  gap: 0;
  line-height: 1.2;
}
.wxp__pl {
  display: flex;
  align-items: center;
  gap: 8px;
}
.wxp__pn {
  font-size: 10px;
  font-weight: 500;
}
.wxp__sec {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.wxp__sec .btn {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wx-panel-enter-active,
.wx-panel-leave-active {
  transition:
    opacity 140ms ease,
    transform 160ms ease;
}
.wx-panel-enter-from,
.wx-panel-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
</style>
