<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { IconAccessPoint, IconArrowUpRight, IconCheck, IconDrone, IconSearch, IconUserCircle } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { ago, clock, eventStatusText, fieldName, severityText } from '@/lib/format'
import SeverityIcon from '@/components/ops/SeverityIcon.vue'
import type { Severity } from '@/types'
import { useModules } from '@/modules/registry'

const store = useOpsStore()
const { eventKinds } = useModules()
const kindIds = Object.keys(eventKinds)
/** module-contributed category filter (e.g. «Метео»); null shows every event */
const kind = ref<string | null>(null)
const kindCounts = computed(() => {
  const c: Record<string, number> = {}
  for (const e of store.events) if (e.kind) c[e.kind] = (c[e.kind] ?? 0) + 1
  return c
})
const q = ref('')
const sev = reactive<Record<Severity, boolean>>({ critical: true, warning: true, info: true })
const onlyOpen = ref(false)
const selectedId = ref<string | null>(store.openEvents[0]?.id ?? store.events[0]?.id ?? null)

const counts = computed(() => {
  const c = { critical: 0, warning: 0, info: 0 }
  store.events.forEach((e) => c[e.severity]++)
  return c
})
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  return store.events.filter(
    (e) =>
      sev[e.severity] &&
      (!kind.value || e.kind === kind.value) &&
      (!onlyOpen.value || e.status === 'new' || e.status === 'ack') &&
      (!s || [e.text, e.source, store.sourceName(e.source), e.id, fieldName(e.fieldId)].some((x) => x.toLowerCase().includes(s))),
  )
})
const selected = computed(() => store.events.find((e) => e.id === selectedId.value))
const kindDetail = computed(() => (selected.value?.kind ? eventKinds[selected.value.kind]?.detail : undefined))
const unit = computed(() => (selected.value ? store.unitById.get(selected.value.source) : undefined))
const swarm = computed(() => (selected.value ? store.swarmById.get(selected.value.source) : undefined))
const related = computed(() =>
  selected.value ? store.events.filter((e) => e.source === selected.value!.source && e.id !== selected.value!.id).slice(0, 4) : [],
)
const lostLink = computed(() => unit.value?.status === 'offline')
const operator = computed(() => (unit.value && unit.value.kind !== 'drone' ? unit.value.operator : ''))
const mapSwarmId = computed(() => swarm.value?.id ?? (unit.value?.kind === 'drone' ? unit.value.swarmId : undefined))
const sevs: Severity[] = ['critical', 'warning', 'info']
</script>

<template>
  <div class="events">
    <main class="events__main">
      <header class="events__head">
        <h1>Журнал подій</h1>
        <span class="mono dim fs-xs">сьогодні · {{ store.events.length }} подій · {{ store.openEvents.length }} нових</span>
        <div class="grow"></div>
        <div class="sev-filters" role="group" aria-label="Фільтр за рівнем">
          <button v-for="s in sevs" :key="s" class="sev-chip" :data-sev="s" :aria-pressed="sev[s]" @click="sev[s] = !sev[s]">
            <i></i>{{ severityText[s] }} <span class="mono">{{ counts[s] }}</span>
          </button>
          <template v-if="kindIds.length">
            <span class="sev-filters__sep"></span>
            <button
              v-for="k in kindIds"
              :key="k"
              class="sev-chip kind-chip"
              :aria-pressed="kind === k"
              @click="kind = kind === k ? null : k"
            >
              <component :is="eventKinds[k].icon" :size="14" />{{ eventKinds[k].label }} <span class="mono">{{ kindCounts[k] ?? 0 }}</span>
            </button>
          </template>
        </div>
        <div class="seg" role="radiogroup" aria-label="Статус">
          <button role="radio" :aria-checked="!onlyOpen" @click="onlyOpen = false">Усі</button>
          <button role="radio" :aria-checked="onlyOpen" @click="onlyOpen = true">Відкриті</button>
        </div>
        <label class="field__box search">
          <IconSearch :size="15" class="dim" />
          <input v-model="q" aria-label="Пошук подій" placeholder="Пошук подій" />
        </label>
      </header>

      <div class="events__table">
        <table>
          <thead>
            <tr class="label">
              <th class="c-time">Час</th>
              <th class="c-sev">Рівень</th>
              <th class="c-src">Об'єкт</th>
              <th>Подія</th>
              <th class="c-field">Поле</th>
              <th class="c-status">Статус</th>
              <th class="c-act"><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="e in rows"
              :key="e.id"
              :class="{ 'is-sel': e.id === selectedId }"
              :data-sev="e.severity"
              tabindex="0"
              @click="selectedId = e.id"
              @keydown.enter="selectedId = e.id"
            >
              <td class="mono muted">{{ clock(e.ts) }}</td>
              <td><SeverityIcon :severity="e.severity" with-text /></td>
              <td class="mono">
                <span v-if="e.kind && eventKinds[e.kind]" class="src-kind"><component :is="eventKinds[e.kind].icon" :size="14" />{{ store.sourceName(e.source) }}</span>
                <template v-else>{{ store.sourceName(e.source) }}</template>
              </td>
              <td>{{ e.text }}</td>
              <td class="mono muted">{{ fieldName(e.fieldId) }}</td>
              <td><span class="st" :data-st="e.status">{{ eventStatusText[e.status] }}</span></td>
              <td class="c-act">
                <button v-if="e.status === 'new'" class="btn btn--sm" @click.stop="store.ackEvent(e.id)">Підтвердити</button>
              </td>
            </tr>
            <tr v-if="!rows.length"><td colspan="7" class="empty muted">Немає подій за обраними фільтрами</td></tr>
          </tbody>
        </table>
      </div>
    </main>

    <aside class="detail" :class="{ 'detail--wide': kindDetail }" aria-label="Деталі події">
      <component :is="kindDetail" v-if="selected && kindDetail" :key="selected.id" :event="selected" />
      <template v-else-if="selected">
        <div class="detail__head">
          <SeverityIcon :severity="selected.severity" with-text :size="16" />
          <span class="mono dim fs-xs">{{ selected.id }}</span>
          <h2>{{ store.sourceName(selected.source) }}: {{ selected.text }}</h2>
          <p v-if="selected.detail" class="muted fs-sm">{{ selected.detail }}</p>
        </div>
        <div class="detail__body">
          <section>
            <span class="label">Обставини</span>
            <div class="facts">
              <div><div class="label">Час</div><div class="mono">{{ clock(selected.ts) }}</div></div>
              <div><div class="label">Поле</div><div class="mono">{{ fieldName(selected.fieldId) }}</div></div>
              <div><div class="label">Статус</div><div>{{ eventStatusText[selected.status] }}</div></div>
              <template v-if="unit">
                <div><div class="label">Позиція</div><div class="mono">{{ unit.pos[1].toFixed(4) }}, {{ unit.pos[0].toFixed(4) }}</div></div>
                <div><div class="label">Пакет</div><div class="mono" :class="{ 't-warning': lostLink }">{{ ago(unit.lastSeen, store.now) }}</div></div>
                <div><div class="label">Відповідальний</div><div>{{ selected.assignee ?? '—' }}</div></div>
              </template>
            </div>
            <RouterLink v-if="unit && unit.kind !== 'drone'" :to="`/units/${unit.id}`" class="open-link">Картка {{ unit.name }} <IconArrowUpRight :size="14" /></RouterLink>
            <RouterLink v-else-if="mapSwarmId" to="/" class="open-link" @click="store.select({ type: 'swarm', id: mapSwarmId })">Показати на карті <IconArrowUpRight :size="14" /></RouterLink>
          </section>

          <section v-if="related.length">
            <span class="label">Пов'язані події</span>
            <ol class="chrono">
              <li v-for="r in related" :key="r.id"><i :data-sev="r.severity"></i><span class="mono dim">{{ clock(r.ts, false) }}</span> {{ r.text }}</li>
            </ol>
          </section>

          <section v-if="lostLink">
            <span class="label">Рекомендовані дії</span>
            <button class="action" @click="store.dispatchScout(selected.id)"><IconDrone :size="16" class="muted" /><span class="grow">Направити розвідувальний борт з Рою C</span><span class="mono dim">2 хв</span></button>
            <button class="action" @click="store.log('info', selected.source, `Виклик оператора ${operator}`)"><IconUserCircle :size="16" class="muted" /><span class="grow">Зателефонувати оператору {{ operator }}</span></button>
            <button class="action" @click="store.dispatchScout(selected.id)"><IconAccessPoint :size="16" class="muted" /><span class="grow">Розгорнути ретранслятор на дроні</span></button>
          </section>
        </div>
        <div class="detail__foot">
          <button class="btn" :disabled="selected.status === 'resolved' || selected.status === 'closed'" @click="store.assignEvent(selected.id, 'Оператор 1')">Призначити мені</button>
          <button v-if="selected.status === 'new'" class="btn btn--primary" @click="store.ackEvent(selected.id)"><IconCheck :size="16" stroke="2" /> Підтвердити</button>
          <button v-else class="btn btn--primary" :disabled="selected.status === 'resolved' || selected.status === 'closed'" @click="store.resolveEvent(selected.id)"><IconCheck :size="16" stroke="2" /> Вирішено</button>
        </div>
      </template>
      <div v-else class="muted empty">Виберіть подію в таблиці.</div>
    </aside>
  </div>
</template>

<style scoped>
.events {
  display: flex;
  min-height: 0;
}
.events__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.events__head {
  padding: 14px 20px;
  border-bottom: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.events__head h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.fs-xs {
  font-size: var(--fs-xs);
}
.fs-sm {
  font-size: var(--fs-sm);
}
.sev-filters {
  display: flex;
  gap: 6px;
}
.sev-chip {
  height: 30px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border-radius: 15px;
  border: 1px solid var(--c-line-strong);
  background: transparent;
  color: var(--c-text-3);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.sev-chip[aria-pressed='true'] {
  color: var(--c-text);
}
.sev-chip[data-sev='critical'][aria-pressed='true'] {
  border-color: var(--c-critical);
}
.sev-chip[data-sev='warning'][aria-pressed='true'] {
  border-color: var(--c-warning);
}
.sev-filters__sep {
  width: 1px;
  height: 20px;
  align-self: center;
  background: var(--c-line);
}
.kind-chip[aria-pressed='true'] {
  border-color: var(--c-text);
  background: var(--c-raised);
}
.src-kind {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sev-chip i {
  width: 8px;
  height: 8px;
  background: var(--c-text-3);
}
.sev-chip[data-sev='critical'] i {
  background: var(--c-critical);
  transform: rotate(45deg);
}
.sev-chip[data-sev='warning'] i {
  width: 0;
  height: 0;
  background: none;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-bottom: 8px solid var(--c-warning);
}
.sev-chip[data-sev='info'] i {
  border-radius: 50%;
}
.events__head .seg > button {
  height: 30px;
}
.search {
  height: 32px;
  width: 220px;
  border-color: var(--c-line);
}
.events__table {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-sm);
}
thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--c-chrome);
  text-align: left;
  font-weight: 500;
  padding: 10px 8px;
}
thead th:first-child,
tbody td:first-child {
  padding-left: 20px;
}
thead th:last-child,
tbody td:last-child {
  padding-right: 20px;
}
.c-time {
  width: 86px;
}
.c-sev {
  width: 140px;
}
.c-src {
  width: 90px;
}
.c-field {
  width: 70px;
}
.c-status {
  width: 120px;
}
.c-act {
  width: 120px;
  text-align: right;
}
tbody tr {
  cursor: pointer;
  transition: background var(--dur-fast);
}
tbody tr:hover {
  background: var(--c-hover);
}
tbody tr.is-sel {
  background: var(--c-hover);
}
tbody tr.is-sel td:first-child {
  box-shadow: inset 3px 0 0 var(--c-text-2);
}
tbody tr.is-sel[data-sev='warning'] td:first-child {
  box-shadow: inset 3px 0 0 var(--c-warning);
}
tbody tr.is-sel[data-sev='critical'] td:first-child {
  box-shadow: inset 3px 0 0 var(--c-critical);
}
tbody td {
  padding: 9px 8px;
  border-top: 1px solid var(--c-line-soft);
  height: 44px;
}
.st {
  font-size: var(--fs-xs);
  padding: 2px 8px;
  border-radius: var(--r-sm);
  color: var(--c-text-3);
}
.st[data-st='new'] {
  border: 1px solid var(--c-text);
  color: var(--c-text);
}
.st[data-st='ack'] {
  background: var(--c-line);
  color: var(--c-text-2);
}
.empty {
  padding: 24px 20px;
}
/* detail */
.detail.detail--wide {
  width: 440px;
}
.detail {
  width: 380px;
  flex: none;
  border-left: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.detail__head {
  padding: 16px;
  border-bottom: 1px solid var(--c-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.detail__head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
}
.detail__head p {
  margin: 0;
}
.detail__body {
  flex: 1;
  overflow: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.detail__body section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: var(--fs-sm);
}
.facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 8px;
}
.facts .label {
  font-size: 10px;
  margin-bottom: 2px;
}
.open-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-sm);
}
.chrono {
  list-style: none;
  margin: 0;
  padding: 0 0 0 14px;
  border-left: 1px solid var(--c-line-strong);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.chrono li {
  position: relative;
}
.chrono i {
  position: absolute;
  left: -18px;
  top: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-line-max);
}
.chrono i[data-sev='warning'] {
  background: var(--c-warning);
}
.chrono i[data-sev='critical'] {
  background: var(--c-critical);
}
.action {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-md);
  background: transparent;
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
  transition: background var(--dur-fast);
}
.action:hover {
  background: var(--c-hover);
}
.detail__foot {
  padding: 12px 16px;
  border-top: 1px solid var(--c-line);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
</style>
