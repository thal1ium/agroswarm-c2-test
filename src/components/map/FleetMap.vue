<script setup lang="ts">
import maplibregl, { type Map as MLMap, type Marker } from 'maplibre-gl'
import { onBeforeUnmount, provide, ref, watch } from 'vue'
import { IconFocus2, IconMinus, IconPlus } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { emptyFC, fieldLabelsFC, fieldsFC, linesFC, useMap, zonesFC } from '@/map/useMap'
import { siteMarkerEl, unitMarkerEl } from '@/map/markers'
import type { LngLat } from '@/types'
import MapLegend from './MapLegend.vue'
import { useModules } from '@/modules/registry'
import { FLEET_MAP_KEY } from '@/modules/types'

const props = withDefaults(
  defineProps<{ controlsLeft?: number; legendLeft?: number; controlsRight?: number; controlsTopRight?: number; padLeft?: number; padRight?: number }>(),
  { controlsLeft: 12, legendLeft: 12, controlsRight: 12, controlsTopRight: 12, padLeft: 0, padRight: 0 },
)

const store = useOpsStore()
const el = ref<HTMLElement | null>(null)
const allFieldPoints = (): LngLat[] => [...store.fields.flatMap((f) => f.polygon), store.base.pos]
const { whenReady, setData, zoomIn, zoomOut, fit, map } = useMap(el, allFieldPoints)

const baseLayer = ref<'scheme' | 'satellite'>('scheme')
const markers = new Map<string, { marker: Marker; el: HTMLElement }>()

function syncMarkers(m: MLMap) {
  const sel = store.selection
  const groupLead = new Set(store.swarms.map((s) => s.droneIds[0]))
  for (const u of store.units) {
    let entry = markers.get(u.id)
    if (!entry) {
      const node = unitMarkerEl(u.kind, u.name, () =>
        store.select(u.kind === 'drone' ? { type: 'swarm', id: u.swarmId } : { type: 'unit', id: u.id }),
      )
      entry = { marker: new maplibregl.Marker({ element: node }).setLngLat(u.pos).addTo(m), el: node }
      markers.set(u.id, entry)
    }
    entry.marker.setLngLat(u.pos)
    const d = entry.el.dataset
    d.state = u.status
    const isSelSwarm = u.kind === 'drone' && sel?.type === 'swarm' && sel.id === u.swarmId
    const isSelUnit = sel?.type === 'unit' && sel.id === u.id
    d.active = String((isSelSwarm && ['working', 'hover', 'paused'].includes(u.status)) || (isSelUnit && u.kind !== 'drone' && u.status === 'working'))
    d.selected = String(isSelUnit)
    if (u.kind === 'drone' && groupLead.has(u.id)) {
      const s = store.swarmById.get(u.swarmId)
      d.groupLabel = String(u.status !== 'charging' && u.status !== 'ready')
      const label = entry.el.querySelector('.um__label')
      if (label && s) label.textContent = `${s.name.toUpperCase()} · ${s.droneIds.length}`
    }
  }
}

function syncLayers() {
  setData('done', linesFC(store.coverage.done))
  setData('planned', linesFC(store.coverage.planned))
  const rtb = store.drones.filter((d) => d.status === 'rtb').map((d) => [d.pos, store.base.pos] as LngLat[])
  setData('routes', linesFC(rtb))
}

whenReady((m) => {
  setData('fields', fieldsFC(store.fields))
  setData('field-labels', fieldLabelsFC(store.fields))
  setData('zones', zonesFC(store.zones))
  setData('sectors', emptyFC())
  new maplibregl.Marker({ element: siteMarkerEl('БАЗА-1', 'base'), anchor: 'left', offset: [-11, 0] }).setLngLat(store.base.pos).addTo(m)
  new maplibregl.Marker({ element: siteMarkerEl('ДОЗАПРАВКА', 'refill'), anchor: 'left', offset: [-10, 0] }).setLngLat(store.refillPoint.pos).addTo(m)
  m.addSource('satellite', {
    type: 'raster',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    tileSize: 256,
    attribution: 'Imagery © Esri',
    maxzoom: 18,
  })
  m.addLayer(
    {
      id: 'satellite',
      type: 'raster',
      source: 'satellite',
      layout: { visibility: 'none' },
      paint: { 'raster-brightness-max': 0.5, 'raster-saturation': -0.5, 'raster-contrast': -0.1 },
    },
    'fields-fill',
  )
  syncMarkers(m)
  syncLayers()
  fit(allFieldPoints(), framePad(), 0)
})

/** Keeps the camera framed in the part of the map not covered by floating panels. */
const framePad = () => ({ top: 56, bottom: 64, left: props.padLeft + 40, right: props.padRight + 40 })

// map overlays contributed by modules get the map through injection
const { mapOverlays } = useModules()
provide(FLEET_MAP_KEY, { map, whenReady, setData, fit, framePad })
watch(
  () => [props.padLeft, props.padRight],
  () => whenReady(() => fit(allFieldPoints(), framePad(), 300)),
)

watch(
  () => store.now,
  () => whenReady((m) => {
    syncMarkers(m)
    syncLayers()
  }),
)
watch(
  () => store.selection,
  () => whenReady(syncMarkers),
  { deep: true },
)
watch(baseLayer, (v) =>
  whenReady((m) => {
    m.setLayoutProperty('satellite', 'visibility', v === 'satellite' ? 'visible' : 'none')
    m.setPaintProperty('fields-fill', 'fill-opacity', v === 'satellite' ? 0.15 : 0.72)
  }),
)

function focusSelection() {
  const s = store.selectedSwarm
  const u = store.selectedUnit
  const pad = framePad()
  if (s) fit(store.dronesOf(s).map((d) => d.pos), { ...pad, top: pad.top + 100, bottom: pad.bottom + 100 })
  else if (u) map.value?.easeTo({ center: u.pos, zoom: 16, duration: 400, padding: { top: 0, bottom: 0, left: props.padLeft, right: props.padRight } })
  else fit(allFieldPoints(), pad)
}

onBeforeUnmount(() => markers.clear())
</script>

<template>
  <div class="fleet-map" :style="{ '--cl': `${controlsLeft}px`, '--ll': `${legendLeft}px`, '--cr': `${controlsRight}px`, '--ctr': `${controlsTopRight}px` }">
    <div ref="el" class="fleet-map__canvas" role="region" aria-label="Карта сектора з позиціями техніки"></div>

    <div class="fleet-map__tl">
      <div class="layer-switch" role="radiogroup" aria-label="Підкладка карти">
        <button role="radio" :aria-checked="baseLayer === 'scheme'" @click="baseLayer = 'scheme'">Схема</button>
        <button role="radio" :aria-checked="baseLayer === 'satellite'" @click="baseLayer = 'satellite'">Супутник</button>
      </div>
    </div>
    <div class="fleet-map__tr">
      <button class="icon-btn" aria-label="Збільшити" @click="zoomIn"><IconPlus :size="16" stroke="1.75" /></button>
      <button class="icon-btn" aria-label="Зменшити" @click="zoomOut"><IconMinus :size="16" stroke="1.75" /></button>
      <button class="icon-btn" aria-label="Центрувати на виділеному" @click="focusSelection"><IconFocus2 :size="16" stroke="1.75" /></button>
    </div>
    <MapLegend class="fleet-map__bl" :satellite="baseLayer === 'satellite'" />
    <component :is="c" v-for="(c, i) in mapOverlays" :key="i" />
  </div>
</template>

<style scoped>
.fleet-map {
  position: relative;
  height: 100%;
  min-height: 320px;
  background: var(--c-map);
  overflow: hidden;
}
.fleet-map__canvas {
  position: absolute;
  inset: 0;
}
.fleet-map__tl,
.fleet-map__tr,
.fleet-map__bl {
  position: absolute;
  z-index: 2;
}
.fleet-map__tl {
  top: 12px;
  left: var(--cl, 12px);
  transition: left 160ms ease;
  display: flex;
  gap: 6px;
}
.fleet-map__tr {
  top: var(--ctr, 12px);
  right: var(--cr, 12px);
  transition:
    right 160ms ease,
    top 160ms ease;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fleet-map__bl {
  left: var(--ll, 12px);
  bottom: 12px;
  transition: left 160ms ease;
}
.fleet-map__tr .icon-btn {
  background: var(--glass-bg);
  border-color: rgb(255 255 255 / 0.07);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
}
.layer-switch {
  display: flex;
  border: 1px solid rgb(255 255 255 / 0.07);
  border-radius: var(--r-md);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
  overflow: hidden;
}
.layer-switch button {
  height: 30px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--c-text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.layer-switch button + button {
  border-left: 1px solid var(--c-line);
}
.layer-switch button[aria-checked='true'] {
  background: var(--c-raised);
  color: var(--c-text);
  font-weight: 500;
}
</style>
