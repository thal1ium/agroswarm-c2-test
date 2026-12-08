<script setup lang="ts">
import { computed, reactive } from 'vue'
import { IconCheck } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { eventStatusText, severityText } from '@/lib/format'
import type { OpsEvent } from '@/types'
import { useWeatherStore } from '../store'
import { PHENOMENON_LABEL, stormTitle } from '../presets'
import { rescheduleAtMin } from '../engine/impact'
import type { Action, Phenomenon } from '../types'
import { PHENOMENON_ICON, STORM_ICON, compass8 } from './labels'
import { STRIKES, counted } from '../text'
import { countsText, impactCounts, tallyText, timeLabel } from '../stormEvents'

const props = defineProps<{ event: OpsEvent }>()
const ops = useOpsStore()
const ws = useWeatherStore()

const storm = computed(() => (props.event.ref ? ws.stormById.get(props.event.ref) : undefined))
const a = computed(() => (props.event.ref ? ws.assessmentById.get(props.event.ref) : undefined))
/** sim moments of this storm keep the label they got when the storm appeared */
const at = (min: number) => ws.labelIn(props.event.ref ?? 'live', min)
const sevClass = computed(() => ({ critical: 't-critical', warning: 't-warning', info: 'muted' })[props.event.severity])

/** the storm's own event (vs a fact/action event that only refers to the storm) */
const isStormEvent = computed(() => {
  const ref = props.event.ref
  if (!ref) return false
  // live storms are tracked by id; a closed storm's event is recognised by its text
  return ws.evState.eventIds.get(ref) === props.event.id || (props.event.source === ref && props.event.text.startsWith(`${ref} · `))
})
/** what actually happened (separate from what is still ahead) */
const consequences = computed(() => (props.event.ref ? tallyText(ws.evState.tally.get(props.event.ref)) : '') || 'немає')
const counts = computed(() => {
  const c = impactCounts(a.value)
  return countsText(c.objects, c.conflicts, c.atRisk)
})
/** the event keeps its peak severity; the current level is shown next to it when lower */
const nowLevel = computed(() => {
  const l = a.value?.level
  if (!l || !isStormEvent.value) return ''
  const rank = { none: 0, info: 1, warning: 2, critical: 3 }[l]
  const sev = { info: 1, warning: 2, critical: 3 }[props.event.severity]
  return rank < sev ? levelText[l] : ''
})
const timeline = computed(() => (props.event.ref ? (ws.evState.timelines[props.event.ref] ?? []) : []))
const levelText: Record<string, string> = { critical: 'критична', warning: 'небезпека', info: 'прогноз', none: 'загрози немає' }
const objects = computed(() =>
  (a.value?.impacts ?? []).map((i) => ({
    id: i.target.id,
    name: i.target.name,
    context: i.target.context,
    level: i.level,
    eta: i.etaMin < 0.5 ? 'зараз' : `${Math.round(i.etaMin)} хв`,
    by: i.target.kind === 'air' && i.decideByMin !== undefined ? (i.decideByMin > 0 ? `до ${at(i.decideByMin)}` : 'негайно') : '',
  })),
)

const air = computed(() => a.value?.impacts.find((i) => i.target.kind === 'air' && (i.level === 'warning' || i.level === 'critical')))
const title = computed(() => {
  const s = storm.value
  const first = a.value?.fieldWindows[0]
  if (!s || !isStormEvent.value) return props.event.text
  return first ? `${stormTitle(s.type, s.ef)} — фронт на ${first.name} ${first.window.from < 0.5 ? 'зараз' : 'о ' + at(first.window.from)}` : stormTitle(s.type, s.ef)
})
const summary = computed(() => {
  const s = storm.value
  if (!s) return ''
  const parts = [`Осередок ${s.id} рухається на ${compass8(s.headingDeg)} ${Math.round(s.speedMs * 3.6)} км/год.`]
  const w = a.value?.sectorWindow
  if (w) parts.push(`Вікно небезпеки над сектором 3 — ${at(w.from)}–${at(w.to)}.`)
  else parts.push('Сектор поза зоною небезпеки.')
  const i = air.value
  if (i && i.level === 'warning' && (i.decideByMin ?? 0) > 0) parts.push(`Якщо ${i.target.name} лишиться в повітрі після ${at(i.decideByMin!)}, подія стане критичною.`)
  if (i && i.level === 'critical') parts.push(`${i.target.name} не встигає повернутися до фронту.`)
  return parts.join(' ')
})

function note(p: Phenomenon): string {
  const s = storm.value!
  switch (p.kind) {
    case 'lightning':
      return `${counted(s.strikes.length, STRIKES)} за 10 хв`
    case 'hail':
      return `ядро до ${p.value} ${p.unit}`
    case 'gust':
      return `пориви до ${Math.round(s.windMs)} м/с`
    case 'tornado':
      return `EF${s.ef} · до ${p.value} м/с`
    default:
      return p.value ? `до ${p.value} ${p.unit}` : ''
  }
}

// window chart: 10 min back, 170 min ahead
const SPAN = 180
const PAST = 10
const pos = (min: number) => `${(Math.max(0, Math.min(SPAN, min + PAST)) / SPAN) * 100}%`
const rows = computed(() => {
  if (!a.value) return []
  const out = a.value.fieldWindows.map((f) => ({ id: f.id, name: f.name, w: f.window }))
  if (a.value.baseWindow) out.splice(1, 0, { id: 'base', name: ops.base.name, w: a.value.baseWindow })
  return out
})
/** the chart slides with «now», so its axis is relative */
const axis = computed(() => [`−${PAST} хв`, `+${SPAN / 2 - PAST} хв`, `+${SPAN - PAST} хв`])

// actions with check boxes
const picked = reactive(new Map<string, boolean>())
const actions = computed(() => a.value?.actions ?? [])
const done = (x: Action) => (a.value ? ws.isDone(a.value.stormId, x) : false)
const isPicked = (x: Action) => !done(x) && (picked.get(x.id) ?? x.defaultOn)
const pickedCount = computed(() => actions.value.filter(isPicked).length)
function deadline(x: Action): string {
  if (x.kind === 'reschedule') {
    const m = a.value ? rescheduleAtMin(a.value, x.targetId) : undefined
    return m !== undefined ? `на ${at(m)}` : 'план'
  }
  return x.deadlineMin !== undefined ? `до ${at(Math.max(0, x.deadlineMin))}` : ''
}
function runPicked() {
  const st = a.value?.stormId
  if (!st) return
  for (const x of actions.value.filter(isPicked)) ws.runAction(st, x)
  ops.ackEvent(props.event.id)
}
</script>

<template>
  <div class="wxd">
    <div class="wxd__head">
      <div class="wxd__line" :class="sevClass">
        <component :is="storm ? STORM_ICON[storm.type] : STORM_ICON.thunderstorm" :size="16" />
        {{ severityText[event.severity] }}<template v-if="nowLevel"> · зараз: {{ nowLevel }}</template> · Метео · <span class="mono">{{ event.id }}</span>
        <span class="grow"></span>
        <span v-if="air && air.level === 'warning' && (air.decideByMin ?? 0) > 0" class="mono muted">ескалація о {{ at(air.decideByMin!) }}</span>
      </div>
      <h2>{{ title }}</h2>
      <p class="muted">{{ storm ? summary : event.text }}</p>
      <p v-if="!isStormEvent && event.ref" class="mono dim wxd__ref">Пов'язано зі штормом {{ event.ref }}</p>
    </div>

    <div v-if="storm && a" class="wxd__body">
      <section>
        <div class="wxd__sh"><span class="label">Тип явищ</span><span class="label wxd__small">ймовірність · джерело</span></div>
        <div class="wxd__phen">
          <template v-for="p in storm.phenomena" :key="p.kind">
            <component :is="PHENOMENON_ICON[p.kind]" :size="16" />
            <span>{{ PHENOMENON_LABEL[p.kind] }} <span class="muted">· {{ note(p) }}</span></span>
            <span class="wx-prob"><i :style="{ width: `${p.prob * 100}%` }"></i></span>
            <span class="mono wxd__r">{{ Math.round(p.prob * 100) }}%</span>
            <span class="mono dim">{{ p.source }}</span>
          </template>
        </div>
      </section>

      <section>
        <div class="wxd__sh"><span class="label">Вікно небезпеки по об'єктах</span><span class="mono dim wxd__small">{{ axis.join(' · ') }}</span></div>
        <div v-if="rows.length" class="wxd__wins">
          <template v-for="r in rows" :key="r.id">
            <span class="mono">{{ r.name }}</span>
            <span class="wx-track">
              <span class="wx-track__win" :style="{ left: pos(r.w.from), width: `calc(${pos(r.w.to)} - ${pos(r.w.from)})` }"></span>
              <span class="wx-track__now" :style="{ left: pos(0) }"></span>
            </span>
            <span class="mono muted">{{ at(r.w.from) }}–{{ at(r.w.to) }}</span>
          </template>
        </div>
        <p v-else class="muted">Поля й база поза зоною небезпеки в горизонті 3 год.</p>
      </section>

      <section v-if="objects.length">
        <div class="wxd__sh"><span class="label">Зачеплені об'єкти</span><span class="label wxd__small">рівень · ETA · рішення</span></div>
        <p class="muted wxd__counts">{{ counts }}</p>
        <div class="wxd__objs">
          <template v-for="o in objects" :key="o.id">
            <span><b>{{ o.name }}</b> <span class="muted">· {{ o.context }}</span></span>
            <span class="wx-level wxd__lv" :data-level="o.level">{{ levelText[o.level] }}</span>
            <span class="mono wxd__r">{{ o.eta }}</span>
            <span class="mono muted wxd__r">{{ o.by }}</span>
          </template>
        </div>
      </section>

      <p class="wxd__counts"><span class="label">Наслідки</span> <span class="muted">{{ consequences }}</span></p>

      <section v-if="actions.length">
        <span class="label">Рекомендовані дії</span>
        <label v-for="x in actions" :key="x.id" class="wxd__act" :data-primary="x.primary && !done(x)" :data-done="done(x)">
          <input type="checkbox" :checked="isPicked(x)" :disabled="done(x)" @change="picked.set(x.id, ($event.target as HTMLInputElement).checked)" />
          <span><b>{{ x.label }}</b><br /><span class="muted">{{ done(x) ? 'виконано' : x.note }}</span></span>
          <span class="mono" :class="x.primary && !done(x) ? 't-warning' : 'muted'">{{ done(x) ? '' : deadline(x) }}</span>
        </label>
      </section>

      <section v-if="timeline.length">
        <span class="label">Хронологія</span>
        <ol class="wxd__tl">
          <li v-for="(l, k) in timeline" :key="k"><i :data-level="l.level"></i><span class="mono dim">{{ timeLabel(l.ts) }}</span> {{ l.text }}</li>
        </ol>
      </section>

      <div class="mono dim wxd__src">Джерело: симулятор погоди (мок) · радар, блискавки, модель · пороги: профіль «Дрони, обприскування»</div>
    </div>
    <div v-else class="wxd__body">
      <p class="muted">Шторм {{ event.ref }} уже не активний: він пройшов сектор, розсіявся або його видалено.</p>
      <div class="mono dim">Статус події: {{ eventStatusText[event.status] }}</div>
      <p class="wxd__counts"><span class="label">Наслідки</span> <span class="muted">{{ consequences }}</span></p>
      <section v-if="timeline.length">
        <span class="label">Хронологія</span>
        <ol class="wxd__tl">
          <li v-for="(l, k) in timeline" :key="k"><i :data-level="l.level"></i><span class="mono dim">{{ timeLabel(l.ts) }}</span> {{ l.text }}</li>
        </ol>
      </section>
    </div>

    <div class="wxd__foot">
      <button class="btn" :disabled="event.status === 'resolved' || event.status === 'closed'" @click="ops.assignEvent(event.id, 'Оператор 1')">Призначити мені</button>
      <button v-if="storm && a" class="btn btn--primary" :disabled="!pickedCount" @click="runPicked"><IconCheck :size="16" stroke="2" /> Виконати вибрані · {{ pickedCount }}</button>
      <button v-else class="btn btn--primary" :disabled="event.status === 'resolved' || event.status === 'closed'" @click="ops.resolveEvent(event.id)"><IconCheck :size="16" stroke="2" /> Вирішено</button>
    </div>
  </div>
</template>

<style scoped>
.wxd {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.wxd__head {
  padding: 16px;
  border-bottom: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wxd__line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-sm);
}
.wxd__head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
}
.wxd__head p {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: 1.45;
}
.wxd__body {
  flex: 1;
  overflow: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  font-size: var(--fs-sm);
}
.wxd__body section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wxd__body p {
  margin: 0;
}
.wxd__sh {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.wxd__small {
  font-size: 10px;
}
.wxd__phen {
  display: grid;
  grid-template-columns: 16px 1fr 72px 34px 64px;
  gap: 10px;
  align-items: center;
}
.wxd__r {
  text-align: right;
}
.wxd__wins {
  display: grid;
  grid-template-columns: 58px 1fr 84px;
  gap: 6px 10px;
  align-items: center;
}
.wxd__act {
  display: grid;
  grid-template-columns: 16px 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 9px 12px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  cursor: pointer;
}
.wxd__act[data-primary='true'] {
  border-color: var(--c-warning-line);
  background: var(--c-warning-bg);
}
.wxd__act[data-done='true'] {
  opacity: 0.55;
  cursor: default;
}
.wxd__act input {
  margin: 0;
  accent-color: var(--c-accent);
}
.wxd__act b {
  font-weight: 600;
}
.wxd__counts {
  font-size: var(--fs-xs);
}
.wxd__ref {
  font-size: var(--fs-xs);
}
.wxd__objs {
  display: grid;
  grid-template-columns: 1fr auto 44px 64px;
  gap: 6px 10px;
  align-items: center;
}
.wxd__objs b {
  font-weight: 600;
}
.wxd__lv {
  font-size: var(--fs-xs);
  color: var(--c-text-2);
}
.wxd__tl {
  list-style: none;
  margin: 0;
  padding: 0 0 0 14px;
  border-left: 1px solid var(--c-line-strong);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wxd__tl li {
  position: relative;
}
.wxd__tl i {
  position: absolute;
  left: -18px;
  top: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-line-max);
}
.wxd__tl i[data-level='warning'] {
  background: var(--c-warning);
}
.wxd__tl i[data-level='critical'] {
  background: var(--c-critical);
}
.wxd__src {
  font-size: 10px;
  line-height: 1.5;
}
.wxd__foot {
  padding: 12px 16px;
  border-top: 1px solid var(--c-line);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr);
  gap: 8px;
}
</style>
