<script setup lang="ts">
import { computed, provide, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconChevronDown,
  IconCircleCheck,
  IconCircleX,
  IconDroplet,
  IconPlayerPlay,
  IconPolygon,
  IconWind,
} from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { PRODUCTS } from '@/mock/sector'
import { polygonAreaHa } from '@/lib/geo'
import { formatDuration, planSpray } from '@/lib/mission'
import { compass, nf1 } from '@/lib/format'
import PlanMap from '@/components/map/PlanMap.vue'
import type { SprayParams } from '@/types'
import { useModules } from '@/modules/registry'
import { PLANNER_KEY, type PlannerCheck, type PlannerLaunch } from '@/modules/types'

const store = useOpsStore()
const route = useRoute()
const router = useRouter()

const availableSwarms = computed(() => store.swarms.filter((s) => s.status === 'ready' || s.status === 'charging'))
const swarmId = ref<string>((route.query.swarm as string) || availableSwarms.value[0]?.id || 'SW-C')
const swarm = computed(() => store.swarmById.get(swarmId.value))
const swarmDrones = computed(() => (swarm.value ? store.dronesOf(swarm.value) : []))
const included = reactive<Record<string, boolean>>({})
watch(
  swarmDrones,
  (ds) => ds.forEach((d) => (included[d.id] ??= true)),
  { immediate: true },
)
const crew = computed(() => swarmDrones.value.filter((d) => included[d.id]))

const p = reactive<SprayParams>({
  fieldId: 'P-09',
  product: PRODUCTS[1],
  rateLHa: 10,
  concentrationPct: 2.5,
  droplet: 'medium',
  altitudeM: 3.5,
  speedKmh: 20,
  swathM: 7,
  overlapPct: 10,
  headingDeg: 92,
  edgeBufferM: 5,
})

const field = computed(() => store.fields.find((f) => f.id === p.fieldId)!)
const valid = computed(
  () => p.rateLHa > 0 && p.swathM >= 2 && p.swathM <= 12 && p.speedKmh >= 3 && p.speedKmh <= 40 && p.altitudeM >= 1.5 && p.altitudeM <= 10 && p.overlapPct >= 0 && p.overlapPct < 50,
)
const plan = computed(() => planSpray(field.value, p, Math.max(1, crew.value.length), store.zones))
const selectedLane = ref(0)

const altRange = computed(() => ({ fine: [2, 3], medium: [2.5, 4], coarse: [3, 5] })[p.droplet])
const altOk = computed(() => p.altitudeM >= altRange.value[0] && p.altitudeM <= altRange.value[1])

type Check = PlannerCheck
/** checks contributed by modules through the planner extension point */
const moduleChecks = shallowRef<(() => PlannerCheck[])[]>([])
const checks = computed<Check[]>(() => {
  const lowBat = crew.value.filter((d) => d.batteryPct < 90)
  const core: Check[] = [
    { ok: !!swarm.value && ['ready', 'charging'].includes(swarm.value.status), blocking: true, text: 'Рій вільний для місії', value: swarm.value?.name },
    { ok: crew.value.length > 0, blocking: true, text: 'Призначено борти', value: `${crew.value.length}` },
    { ok: valid.value, blocking: true, text: 'Параметри в допустимих межах' },
    { ok: true, text: 'Геозону та NFZ завантажено на борти' },
    { ok: true, text: 'RTK FIX на всіх бортах', value: '±2 см' },
    { ok: store.weather.windMs <= 5, blocking: true, text: 'Вітер у межах норми', value: `${store.weather.windMs.toFixed(1)} ≤ 5` },
    { ok: store.weather.rainNext3hMm === 0, text: 'Прогноз опадів на 3 год', value: `${store.weather.rainNext3hMm} мм` },
    { ok: true, text: 'Прошивка однакова', value: 'v4.2.1' },
    { ok: true, text: 'Пасічника сповіщено за 24 год' },
    { ok: altOk.value, text: 'Висота відповідає розміру краплі', value: `${altRange.value[0]}–${altRange.value[1]} м`, hint: 'Для обраної краплі змініть висоту або розмір краплі' },
    {
      ok: lowBat.length === 0,
      text: lowBat.length ? `${lowBat.map((d) => d.id).join(', ')}: заряд АКБ нижче 90%` : 'Заряд АКБ ≥ 90% на всіх бортах',
      hint: 'Сектор буде скорочено або потрібна заміна АКБ',
    },
  ]
  return [...core, ...moduleChecks.value.flatMap((f) => f())]
})
const blocking = computed(() => checks.value.filter((c) => !c.ok && c.blocking))
const warnings = computed(() => checks.value.filter((c) => !c.ok && !c.blocking))
const ack = ref(false)
watch(warnings, (w) => w.length === 0 && (ack.value = false))
const canLaunch = computed(() => blocking.value.length === 0 && (warnings.value.length === 0 || ack.value))
const stepDone = computed(() => [!!p.fieldId, p.rateLHa > 0, valid.value, blocking.value.length === 0 && warnings.value.length === 0])
const steps = ['Поле', 'Внесення', 'Політ', 'Перевірка']

function launch() {
  if (!canLaunch.value || !swarm.value) return
  store.launchMission(swarm.value.id, { ...p }, plan.value, crew.value.map((d) => d.id))
  router.push('/')
}

// ── extension point for modules (weather window, scheduled start…) ──
const { plannerPanels, plannerMapOverlays } = useModules()
const launchOverride = shallowRef<PlannerLaunch | null>(null)
provide(PLANNER_KEY, {
  ctx: {
    get fieldId() { return p.fieldId },
    get swarmId() { return swarmId.value },
    get crewIds() { return crew.value.map((d) => d.id) },
    get durationMin() { return plan.value.durationMin },
    get params() { return p },
    get plan() { return plan.value },
  },
  registerChecks(source) {
    moduleChecks.value = [...moduleChecks.value, source]
    return () => (moduleChecks.value = moduleChecks.value.filter((f) => f !== source))
  },
  setLaunch(o) {
    launchOverride.value = o
  },
  launchNow: launch,
  get canLaunch() { return canLaunch.value },
})
</script>

<template>
  <div class="planner">
    <!-- ── parameters ─────────────────────── -->
    <aside class="cfg" aria-label="Параметри місії">
      <div class="cfg__head">
        <div class="cfg__title">
          <RouterLink to="/" class="icon-btn" aria-label="Назад до карти" style="width: 28px; height: 28px"><IconArrowBackUp :size="15" /></RouterLink>
          <h1>Нова місія</h1>
          <span class="mono dim">чернетка</span>
        </div>
        <ol class="steps">
          <li v-for="(s, i) in steps" :key="s" :data-done="stepDone[i]">
            <span class="steps__bar"></span><span>{{ i + 1 }} {{ s }}</span>
          </li>
        </ol>
      </div>

      <form class="cfg__body" @submit.prevent>
        <fieldset>
          <legend class="label">Поле та препарат</legend>
          <label class="field">
            <span class="field__label">Поле</span>
            <span class="field__box">
              <IconPolygon :size="15" class="muted" />
              <select v-model="p.fieldId">
                <option v-for="f in store.fields" :key="f.id" :value="f.id">{{ f.name }} · {{ f.crop }} · {{ nf1(polygonAreaHa(f.polygon)) }} га</option>
              </select>
              <IconChevronDown :size="15" class="muted" />
            </span>
          </label>
          <label class="field">
            <span class="field__label">Препарат</span>
            <span class="field__box">
              <IconDroplet :size="15" class="muted" />
              <select v-model="p.product">
                <option v-for="pr in PRODUCTS" :key="pr" :value="pr">{{ pr }}</option>
              </select>
              <IconChevronDown :size="15" class="muted" />
            </span>
          </label>
          <div class="grid2">
            <label class="field">
              <span class="field__label">Норма внесення</span>
              <span class="field__box" :class="{ 'is-invalid': p.rateLHa <= 0 }"><input v-model.number="p.rateLHa" class="mono" type="number" step="0.5" min="1" /><span class="field__unit">л/га</span></span>
            </label>
            <label class="field">
              <span class="field__label">Концентрація</span>
              <span class="field__box"><input v-model.number="p.concentrationPct" class="mono" type="number" step="0.1" min="0" /><span class="field__unit">%</span></span>
            </label>
          </div>
          <div class="field">
            <span class="field__label" id="droplet-l">Розмір краплі</span>
            <div class="droplet" role="radiogroup" aria-labelledby="droplet-l">
              <button type="button" role="radio" :aria-checked="p.droplet === 'fine'" @click="p.droplet = 'fine'">Дрібна</button>
              <button type="button" role="radio" :aria-checked="p.droplet === 'medium'" @click="p.droplet = 'medium'">Середня · 250 мкм</button>
              <button type="button" role="radio" :aria-checked="p.droplet === 'coarse'" @click="p.droplet = 'coarse'">Крупна</button>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend class="label">Параметри польоту</legend>
          <div class="grid2">
            <label class="field">
              <span class="field__label">Висота над культурою</span>
              <span class="field__box" :class="{ 'is-invalid': !altOk }"><input v-model.number="p.altitudeM" class="mono" type="number" step="0.1" min="1.5" max="10" /><span class="field__unit">м</span></span>
            </label>
            <label class="field">
              <span class="field__label">Швидкість</span>
              <span class="field__box"><input v-model.number="p.speedKmh" class="mono" type="number" step="1" min="3" max="40" /><span class="field__unit">км/год</span></span>
            </label>
            <label class="field">
              <span class="field__label">Ширина захвату</span>
              <span class="field__box"><input v-model.number="p.swathM" class="mono" type="number" step="0.5" min="2" max="12" /><span class="field__unit">м</span></span>
            </label>
            <label class="field">
              <span class="field__label">Перекриття</span>
              <span class="field__box"><input v-model.number="p.overlapPct" class="mono" type="number" step="1" min="0" max="49" /><span class="field__unit">%</span></span>
            </label>
          </div>
          <span class="hint">Рекомендовано {{ altRange[0] }}–{{ altRange[1] }} м для обраної краплі при вітрі до 5 м/с.</span>
        </fieldset>

        <fieldset>
          <legend class="label">Буферні зони</legend>
          <div class="panel buffers">
            <label class="kv"><span>Від краю поля</span><span class="buf"><input v-model.number="p.edgeBufferM" class="mono" type="number" min="0" max="50" aria-label="Буфер від краю поля, м" /> м</span></label>
            <div class="kv"><span>Від NFZ (пасіка)</span><span class="mono">{{ store.zones[0].bufferM }} м</span></div>
            <div class="kv"><span>Від водойм</span><span class="mono">30 м</span></div>
            <div class="kv"><span>Від населених пунктів</span><span class="mono">300 м</span></div>
          </div>
        </fieldset>
      </form>
    </aside>

    <!-- ── map ─────────────────────────────── -->
    <PlanMap class="planner__map" :field-id="p.fieldId" :lanes="plan.lanes" :selected-lane="selectedLane" @select-field="(id) => (p.fieldId = id)">
      <div class="overlay-tl">
        <label class="chip">
          Напрям проходів
          <input v-model.number="p.headingDeg" type="range" min="0" max="179" step="1" aria-label="Напрям проходів, градусів" />
          <span class="mono strong">{{ p.headingDeg }}°</span>
        </label>
        <span class="chip"><IconWind :size="14" /><span class="mono strong">{{ store.weather.windMs.toFixed(1) }} м/с · {{ store.weather.windDirDeg }}° {{ compass(store.weather.windDirDeg) }}</span></span>
      </div>
      <component :is="c" v-for="(c, i) in plannerMapOverlays" :key="`mo-${i}`" />
      <dl class="summary kpi-grid">
        <div :title="`Поле ${nf1(plan.fieldHa)} га`"><dt class="label">Площа</dt><dd class="mono">{{ nf1(plan.treatedHa) }} <small>га</small></dd></div>
        <div><dt class="label">Проходів</dt><dd class="mono">{{ plan.passes }}</dd></div>
        <div><dt class="label">Маршрут</dt><dd class="mono">{{ nf1(plan.routeKm) }} <small>км</small></dd></div>
        <div><dt class="label">Розчин</dt><dd class="mono">{{ Math.round(plan.solutionL) }} <small>л</small></dd></div>
        <div><dt class="label">Дозаправки</dt><dd class="mono">{{ plan.refillsPerDrone }}</dd></div>
        <div><dt class="label">Тривалість</dt><dd class="mono t-accent">{{ formatDuration(plan.durationMin) }} <small>год</small></dd></div>
      </dl>
    </PlanMap>

    <!-- ── swarm + checks ─────────────────── -->
    <aside class="crew" aria-label="Розподіл рою та перевірка">
      <div class="crew__body">
        <div class="crew__head">
          <h2>Розподіл рою</h2>
          <label class="field__box crew__swarm">
            <span class="sr-only">Рій</span>
            <select v-model="swarmId">
              <option v-for="s in store.swarms" :key="s.id" :value="s.id" :disabled="!['ready', 'charging'].includes(s.status)">{{ s.name }} · {{ s.droneIds.length }} бортів</option>
            </select>
            <IconChevronDown :size="14" class="muted" />
          </label>
        </div>
        <table class="dt">
          <thead>
            <tr class="label"><th><span class="sr-only">Включити</span></th><th>Борт</th><th>Сектор</th><th>Площа</th><th>АКБ</th></tr>
          </thead>
          <tbody class="mono">
            <tr
              v-for="d in swarmDrones"
              :key="d.id"
              :class="{ 'is-sel': included[d.id] && crew.indexOf(d) === selectedLane, off: !included[d.id] }"
              @click="included[d.id] && (selectedLane = crew.indexOf(d))"
            >
              <td><input v-model="included[d.id]" type="checkbox" :aria-label="`Включити ${d.id}`" @click.stop /></td>
              <td :class="{ 't-accent': included[d.id] && crew.indexOf(d) === selectedLane }">{{ d.id }}</td>
              <td>{{ included[d.id] ? `S${crew.indexOf(d) + 1}` : '—' }}</td>
              <td>{{ included[d.id] ? nf1(plan.sectorHa[crew.indexOf(d)] ?? 0) : '—' }}</td>
              <td :class="{ 't-warning': d.batteryPct < 90 }">{{ Math.round(d.batteryPct) }}</td>
            </tr>
          </tbody>
        </table>

        <component :is="c" v-for="(c, i) in plannerPanels" :key="`pp-${i}`" />

        <div class="crew__head">
          <h2>Передпольотна перевірка</h2>
          <span class="mono dim">{{ checks.filter((c) => c.ok).length }} / {{ checks.length }}</span>
        </div>
        <ul class="checks">
          <li v-for="c in checks" :key="c.text" :data-state="c.ok ? 'ok' : c.blocking ? 'block' : 'warn'">
            <IconCircleCheck v-if="c.ok" :size="16" class="muted" />
            <IconCircleX v-else-if="c.blocking" :size="16" class="t-critical" />
            <IconAlertTriangle v-else :size="16" class="t-warning" />
            <span class="grow">
              <span>{{ c.text }}</span>
              <span v-if="!c.ok && c.hint" class="muted checks__hint">{{ c.hint }}</span>
            </span>
            <span v-if="c.value" class="mono dim">{{ c.value }}</span>
          </li>
        </ul>
      </div>
      <div class="crew__foot">
        <label v-if="warnings.length" class="ack">
          <input v-model="ack" type="checkbox" />
          Підтверджую {{ warnings.length }} попередж. та беру відповідальність
        </label>
        <div class="crew__btns">
          <RouterLink to="/" class="btn">Скасувати</RouterLink>
          <button v-if="launchOverride" class="btn btn--primary" :disabled="!canLaunch" @click="launchOverride.run()">
            <component :is="launchOverride.icon ?? IconPlayerPlay" :size="16" stroke="2" /> {{ launchOverride.label }}
          </button>
          <button v-else class="btn btn--primary" :disabled="!canLaunch" @click="launch"><IconPlayerPlay :size="16" stroke="2" /> Запустити місію</button>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.planner {
  display: flex;
  min-height: 0;
}
/* left */
.cfg {
  width: 360px;
  flex: none;
  border-right: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.cfg__head {
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cfg__title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cfg__title h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.cfg__title .mono {
  font-size: var(--fs-xs);
}
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--c-text-3);
}
.steps li {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.steps__bar {
  height: 3px;
  border-radius: 2px;
  background: var(--c-line);
}
.steps li[data-done='true'] {
  color: var(--c-text-2);
}
.steps li[data-done='true'] .steps__bar {
  background: var(--c-text-2);
}
.cfg__body {
  flex: 1;
  overflow: auto;
  padding: 4px 16px 16px;
}
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
legend {
  padding: 16px 0 8px;
}
.grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.droplet {
  display: grid;
  grid-template-columns: 1fr 1.6fr 1fr;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  overflow: hidden;
}
.droplet button {
  height: 34px;
  border: 0;
  background: var(--c-chrome);
  color: var(--c-text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.droplet button + button {
  border-left: 1px solid var(--c-line-strong);
}
.droplet button[aria-checked='true'] {
  background: var(--c-line);
  color: var(--c-text);
  font-weight: 500;
}
.hint {
  font-size: var(--fs-xs);
  color: var(--c-text-3);
}
.buffers .kv {
  align-items: center;
}
.buf {
  display: flex;
  align-items: center;
  gap: 4px;
}
.buf input {
  width: 48px;
  height: 24px;
  text-align: right;
  background: var(--c-chrome);
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-sm);
  color: var(--c-text);
  padding: 0 6px;
}
/* map */
.planner__map {
  flex: 1;
  min-width: 0;
}
.overlay-tl {
  position: absolute;
  z-index: 2;
  top: 12px;
  left: 12px;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.chip {
  height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid var(--c-line);
  border-radius: var(--r-md);
  background: var(--c-panel);
  font-size: var(--fs-sm);
  color: var(--c-text-2);
}
.chip input[type='range'] {
  width: 120px;
  accent-color: var(--c-accent);
}
.strong {
  color: var(--c-text);
}
.summary {
  position: absolute;
  z-index: 2;
  left: 12px;
  right: 64px;
  bottom: 12px;
  margin: 0;
  grid-template-columns: repeat(6, minmax(0, 1fr));
}
.summary > div {
  padding: 10px 12px;
}
.summary dt {
  font-size: 10px;
}
.summary dd {
  margin: 3px 0 0;
  font-size: 16px;
}
.summary small {
  font-size: var(--fs-xs);
  color: var(--c-text-3);
}
/* right */
.crew {
  width: 340px;
  flex: none;
  border-left: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.crew__body {
  flex: 1;
  overflow: auto;
  padding-bottom: 12px;
}
.crew__head {
  padding: 14px 16px 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.crew__head h2 {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: 600;
}
.crew__swarm {
  height: 28px;
  width: 150px;
  font-size: var(--fs-sm);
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
.dt td {
  padding: 7px 8px;
  border-top: 1px solid var(--c-line-soft);
  cursor: pointer;
}
.dt th:first-child,
.dt td:first-child {
  padding-left: 16px;
  width: 36px;
}
.dt tr:last-child td {
  border-bottom: 1px solid var(--c-line-soft);
}
.dt tr.is-sel td {
  background: var(--c-hover);
}
.dt tr.is-sel td:first-child {
  box-shadow: inset 3px 0 0 var(--c-accent);
}
.dt tr.off td {
  color: var(--c-text-3);
}
.dt input[type='checkbox'] {
  accent-color: var(--c-accent);
  margin: 0;
}
.checks {
  list-style: none;
  margin: 0;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--fs-sm);
}
.checks li {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 6px 0;
}
.checks li .grow {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.checks li[data-state='warn'] {
  align-items: flex-start;
  padding: 8px 10px;
  margin: 4px 0;
  border: 1px solid var(--c-warning-line);
  border-radius: var(--r-md);
  background: var(--c-warning-bg);
}
.checks li[data-state='block'] {
  align-items: flex-start;
  padding: 8px 10px;
  margin: 4px 0;
  border: 1px solid #602d2a;
  border-radius: var(--r-md);
  background: #2e1d1d;
}
.checks__hint {
  font-size: var(--fs-xs);
}
.crew__foot {
  padding: 12px 16px;
  border-top: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ack {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
  color: var(--c-text-2);
  cursor: pointer;
}
.ack input {
  accent-color: var(--c-accent);
  width: 16px;
  height: 16px;
  margin: 0;
}
.crew__btns {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 8px;
}
</style>
