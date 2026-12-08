<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { IconChevronsLeft, IconChevronsRight, IconDrone, IconLayoutSidebar } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import FleetPanel from '@/components/fleet/FleetPanel.vue'
import SelectionPanel from '@/components/fleet/SelectionPanel.vue'
import FleetMap from '@/components/map/FleetMap.vue'
import MissionTimeline from '@/components/ops/MissionTimeline.vue'
import EventFeed from '@/components/ops/EventFeed.vue'
import { useModules } from '@/modules/registry'

const store = useOpsStore()
const { opsOverlays } = useModules()

/** Panel open/closed state is a per-viewer convenience, remembered when storage is available. */
function remembered(key: string, fallback: boolean) {
  const r = ref(fallback)
  try {
    const v = localStorage.getItem(key)
    if (v !== null) r.value = v === '1'
  } catch {
    /* storage unavailable: keep in memory */
  }
  watch(r, (v) => {
    try {
      localStorage.setItem(key, v ? '1' : '0')
    } catch {
      /* ignore */
    }
  })
  return r
}
const fleetOpen = remembered('c2.ops.fleetOpen', true)
const selOpen = remembered('c2.ops.selOpen', true)

// reopen the selection panel whenever something new is selected
watch(
  () => store.selection && `${store.selection.type}:${store.selection.id}`,
  (v, old) => {
    if (v && v !== old) selOpen.value = true
  },
)

const FLEET_W = 300
const SEL_W = 320
const GAP = 12
const PILL_W = 210

const layout = computed(() => ({
  controlsLeft: GAP + (fleetOpen.value ? FLEET_W : PILL_W) + GAP,
  legendLeft: GAP + (fleetOpen.value ? FLEET_W + GAP : 0),
  controlsRight: GAP + (selOpen.value ? SEL_W + GAP : 0),
  controlsTopRight: selOpen.value ? GAP : GAP + 40 + 8, // below the collapsed pill
  padLeft: fleetOpen.value ? FLEET_W + GAP * 2 : 0,
  padRight: selOpen.value ? SEL_W + GAP * 2 : 0,
}))

const selSummary = computed(() => {
  const s = store.selectedSwarm
  const u = store.selectedUnit
  if (s) {
    const p = store.swarmProgress(s)
    return { title: s.name, meta: p ? `${Math.round(p.pct * 100)}%` : s.droneIds.length + ' бортів', accent: s.status === 'spraying' }
  }
  if (u) return { title: u.name, meta: u.task, accent: false }
  return { title: 'Виділено', meta: 'нічого', accent: false }
})
</script>

<template>
  <div class="ops">
    <main class="ops__center">
      <div class="ops__stage">
        <FleetMap
          class="ops__map"
          :controls-left="layout.controlsLeft"
          :legend-left="layout.legendLeft"
          :controls-right="layout.controlsRight"
          :controls-top-right="layout.controlsTopRight"
          :pad-left="layout.padLeft"
          :pad-right="layout.padRight"
        />

        <!-- fleet -->
        <Transition name="panel-l" mode="out-in">
          <div v-if="fleetOpen" key="open" class="float float--left glass" :style="{ width: `${FLEET_W}px` }">
            <FleetPanel @collapse="fleetOpen = false" />
          </div>
          <button v-else key="pill" class="pill pill--left glass" :style="{ width: `${PILL_W}px` }" aria-label="Розгорнути панель флоту" @click="fleetOpen = true">
            <IconLayoutSidebar :size="16" class="muted" />
            <b>Флот</b>
            <span class="mono dim grow">{{ store.onlineCount }}/{{ store.units.length }} онлайн</span>
            <IconChevronsRight :size="15" class="muted" />
          </button>
        </Transition>

        <!-- selection -->
        <Transition name="panel-r" mode="out-in">
          <div v-if="selOpen" key="open" class="float float--right glass" :style="{ width: `${SEL_W}px` }">
            <SelectionPanel @collapse="selOpen = false" />
          </div>
          <button v-else key="pill" class="pill pill--right glass" aria-label="Розгорнути панель виділеного" @click="selOpen = true">
            <IconChevronsLeft :size="15" class="muted" />
            <IconDrone v-if="store.selectedSwarm" :size="16" :class="selSummary.accent ? 't-accent' : 'muted'" />
            <b>{{ selSummary.title }}</b>
            <span class="mono pill__meta" :class="selSummary.accent ? 't-accent' : 'dim'">{{ selSummary.meta }}</span>
          </button>
        </Transition>

        <component :is="c" v-for="(c, i) in opsOverlays" :key="i" />
      </div>

      <div class="ops__bottom">
        <MissionTimeline />
        <EventFeed />
      </div>
    </main>
  </div>
</template>

<style scoped>
.ops {
  display: flex;
  min-height: 0;
}
.ops__center {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.ops__stage {
  position: relative;
  flex: 1;
  min-height: 0;
}
.ops__map {
  position: absolute;
  inset: 0;
}
.float {
  position: absolute;
  z-index: 3;
  top: var(--glass-gap);
  bottom: var(--glass-gap);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.float--left {
  left: var(--glass-gap);
}
.float--right {
  right: var(--glass-gap);
}
.pill {
  position: absolute;
  z-index: 3;
  top: var(--glass-gap);
  height: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  color: var(--c-text);
  font-size: var(--fs-sm);
  cursor: pointer;
  transition: border-color var(--dur-fast);
}
.pill:hover {
  border-color: rgb(255 255 255 / 0.16);
}
.pill b {
  font-weight: 600;
  font-size: var(--fs-md);
}
.pill--left {
  left: var(--glass-gap);
}
.pill--right {
  right: var(--glass-gap);
  max-width: 320px;
}
.pill__meta {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ops__bottom {
  height: 196px;
  flex: none;
  border-top: 1px solid var(--c-line);
  background: var(--c-panel);
  display: flex;
}

/* collapse / expand */
.panel-l-enter-active,
.panel-l-leave-active,
.panel-r-enter-active,
.panel-r-leave-active {
  transition:
    opacity 140ms ease,
    transform 160ms ease;
}
.panel-l-enter-from,
.panel-l-leave-to {
  opacity: 0;
  transform: translateX(-8px);
}
.panel-r-enter-from,
.panel-r-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
</style>
