<script setup lang="ts">
/** W3: «Час старту» — start options, per-mission autopause, weather checks, «Запланувати на». */
import { computed, onBeforeUnmount, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { IconCalendarTime, IconPlayerPlay } from '@tabler/icons-vue'
import { fieldName } from '@/lib/format'
import { formatDuration } from '@/lib/mission'
import type { PlannerCheck } from '@/modules/types'
import { GUST_LIMIT_MS, lastRainEnd, phenomenonText, rainMm, type StartChoice } from '../engine/window'
import { plain } from '../planner'
import { untilText } from '../text'
import { usePlannerWeather } from './usePlannerWeather'

const router = useRouter()
const { api, ws, ops, analysis, hasStorms, options, chosen, interval, at } = usePlannerWeather()

const first = computed(() => analysis.value.windows[0])
const summary = computed(() => {
  const w = first.value
  if (!w) return `Над ${fieldName(api.ctx.fieldId)} погода дозволяє політ найближчі 6 год.`
  return `Над ${fieldName(api.ctx.fieldId)} ${phenomenonText(w.kind)} ${at(w.from)}–${at(w.to)}. Система підбирає старт поза вікном небезпеки.`
    .replace(' грозу ', ' гроза ')
})

function treatedUntil(min: number) {
  const ha = api.ctx.plan.treatedHa * Math.min(1, min / Math.max(1, api.ctx.durationMin))
  return ha.toFixed(1)
}

const cards = computed(() =>
  options.value.map((o) => {
    const after = options.value.find((x) => x.id === 'after')
    switch (o.id) {
      case 'now':
        return { o, title: `Зараз · ${at(0)}`, sub: o.available ? 'погода дозволяє' : (o.reason ?? ''), tag: o.available ? '' : 'блок', tone: 'warning' }
      case 'after':
        return { o, title: `${at(o.startMin)} · після вікна`, sub: o.available ? `${untilText(o.startMin)} · +10 хв на висихання листя` : (o.reason ?? ''), tag: o.available ? 'рекоменд.' : '', tone: 'accent' }
      case 'partial':
        return {
          o,
          title: 'Частково зараз',
          sub: o.available ? `${treatedUntil(o.untilMin ?? 0)} га до ${at(o.untilMin ?? 0)}, решта о ${after?.available ? at(after.startMin) : 'після вікна'}` : (o.reason ?? ''),
          tag: o.available ? '2 етапи' : '',
          tone: 'dim',
        }
    }
  }),
)
const pick = (id: StartChoice, ok: boolean) => ok && (ws.planner.choice = id)

// ── module checks for the chosen start ──────────────────────
const checks = computed<PlannerCheck[]>(() => {
  if (!hasStorms.value) return []
  const xs = analysis.value.samples
  const { a, b } = interval.value
  const inMission = xs.filter((x) => x.t >= a && x.t <= b)
  const step = xs.length > 1 ? xs[1].t - xs[0].t : 1
  const hazardMin = inMission.filter((x) => x.hazard).length * step
  const gust = Math.max(0, ...inMission.map((x) => x.gustMs))
  const mm = rainMm(xs, a, b + 120)
  const lastRain = lastRainEnd(xs, a)
  const dryOk = lastRain === null || a - lastRain >= 10
  const accuracy = Math.round(5 + a * 0.15)
  return [
    { ok: hazardMin === 0, blocking: true, text: 'Гроза / град у вікні місії', value: hazardMin ? `${hazardMin} хв` : 'немає', hint: 'Оберіть старт після вікна або частковий старт' },
    { ok: gust <= GUST_LIMIT_MS, blocking: true, text: 'Пориви вітру, макс. за місію', value: `${gust.toFixed(1)} ≤ ${GUST_LIMIT_MS}` },
    { ok: mm === 0, text: 'Опади під час місії + 2 год', value: `${mm.toFixed(1)} мм`, hint: 'Розчин змиє, якщо дощ піде протягом 2 год після внесення' },
    { ok: dryOk, text: 'Листя сухе після дощу', value: lastRain === null ? '—' : `~${at(lastRain + 10)}` },
    { ok: a <= 60, text: `Точність прогнозу ±${accuracy} хв`, value: a > 60 ? `для ${at(a)}` : undefined, hint: 'Перевірку повторимо в момент старту' },
  ]
})
const unregister = api.registerChecks(() => checks.value)

// ── main button ───────────────────────────────────────────────
watchEffect(() => {
  if (!hasStorms.value) return api.setLaunch(null)
  const c = chosen.value
  const autopause = ws.planner.autopause
  const swarmId = api.ctx.swarmId
  if (c.id === 'after') {
    api.setLaunch({
      label: `Запланувати на ${at(c.startMin)}`,
      icon: IconCalendarTime,
      run: () => {
        ws.schedule({
          swarmId,
          crewIds: [...api.ctx.crewIds],
          fieldId: api.ctx.fieldId,
          params: plain(api.ctx.params),
          plan: plain(api.ctx.plan),
          durationMin: api.ctx.durationMin,
          atSim: ws.simNow + c.startMin * 60_000,
          // freeze exactly the label the operator sees on the button
          atLabel: at(c.startMin),
          autopause,
        })
        router.push('/')
      },
    })
  } else if (c.id === 'partial') {
    const until = c.untilMin ?? 0
    const after = options.value.find((x) => x.id === 'after')
    api.setLaunch({
      label: `Запустити до ${at(until)}`,
      icon: IconPlayerPlay,
      run: () => {
        const fieldId = api.ctx.fieldId
        const rest = after?.available ? at(after.startMin) : 'вікна'
        api.launchNow()
        ws.guardMission(swarmId, { autopause, rtbAtSim: ws.simNow + until * 60_000, note: `решта після ${rest}` })
        ops.log('info', 'C2', `Решта ${fieldName(fieldId)} після ${rest} · частковий старт до ${at(until)}`, { kind: 'weather', ref: ws.storms[0]?.id, fieldId })
      },
    })
  } else {
    api.setLaunch({
      label: 'Запустити місію',
      icon: IconPlayerPlay,
      run: () => {
        api.launchNow()
        ws.guardMission(swarmId, { autopause })
      },
    })
  }
})

onBeforeUnmount(() => {
  unregister()
  api.setLaunch(null)
})
</script>

<template>
  <section v-if="hasStorms" class="wxs" aria-label="Час старту">
    <div class="wxs__head">
      <h2>Час старту</h2>
      <span class="mono dim">тривалість {{ formatDuration(api.ctx.durationMin) }}</span>
    </div>
    <p class="wxs__sum">{{ summary }}</p>
    <div class="wxs__opts" role="radiogroup" aria-label="Час старту">
      <label v-for="c in cards" :key="c.o.id" class="wxs__opt" :data-sel="chosen.id === c.o.id" :data-off="!c.o.available">
        <input type="radio" name="wx-start" :checked="chosen.id === c.o.id" :disabled="!c.o.available" @change="pick(c.o.id, c.o.available)" />
        <span>
          <span class="wxs__t">{{ c.title }}</span><br />
          <span>{{ c.sub }}</span>
        </span>
        <span v-if="c.tag" class="wxs__tag" :class="c.tone === 'warning' ? 't-warning' : c.tone === 'accent' ? 't-accent' : 'mono'">{{ c.tag }}</span>
      </label>
    </div>
    <label class="wxs__auto">
      <input v-model="ws.planner.autopause" type="checkbox" />
      Автопауза й повернення, якщо фронт ближче 15 хв
    </label>
  </section>
</template>

<style scoped>
.wxs {
  padding: 14px 16px 4px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--fs-sm);
}
.wxs__head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.wxs__head h2 {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: 600;
}
.wxs__head .mono {
  font-size: var(--fs-xs);
}
.wxs__sum {
  margin: 0;
  color: var(--c-text-2);
  line-height: 1.4;
}
.wxs__opts {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wxs__opt {
  display: grid;
  grid-template-columns: 16px 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 9px 10px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  color: var(--c-text-2);
  cursor: pointer;
}
.wxs__opt input {
  margin: 0;
  accent-color: var(--c-accent);
}
.wxs__opt[data-sel='true'] {
  border-color: var(--c-accent);
  background: var(--c-accent-bg);
}
.wxs__opt[data-sel='true'] .wxs__t {
  font-weight: 600;
}
.wxs__opt[data-off='true'] {
  cursor: not-allowed;
}
.wxs__t {
  color: var(--c-text);
}
.wxs__tag {
  font-size: var(--fs-xs);
}
.wxs__auto {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
  color: var(--c-text-2);
  cursor: pointer;
}
.wxs__auto input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--c-accent);
}
</style>
