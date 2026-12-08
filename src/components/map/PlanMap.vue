<script setup lang="ts">
import maplibregl from 'maplibre-gl'
import { ref, watch } from 'vue'
import { IconFocus2, IconMinus, IconPlus } from '@tabler/icons-vue'
import { useOpsStore } from '@/stores/ops'
import { fieldLabelsFC, fieldsFC, useMap, zonesFC, type FC } from '@/map/useMap'
import { siteMarkerEl } from '@/map/markers'
import type { LngLat } from '@/types'
import type { Feature } from 'geojson'

const props = defineProps<{ fieldId: string; lanes: LngLat[][]; selectedLane: number }>()
const emit = defineEmits<{ selectField: [id: string] }>()

const store = useOpsStore()
const el = ref<HTMLElement | null>(null)
const field = () => store.fields.find((f) => f.id === props.fieldId)!
const { whenReady, setData, zoomIn, zoomOut, fit } = useMap(el, () => field().polygon)

function sectorsFC(): FC {
  const features: Feature[] = []
  props.lanes.forEach((lane, i) => {
    for (let k = 0; k + 1 < lane.length; k += 2) {
      features.push({ type: 'Feature', properties: { lane: i, selected: i === props.selectedLane }, geometry: { type: 'LineString', coordinates: [lane[k], lane[k + 1]] } })
    }
  })
  return { type: 'FeatureCollection', features }
}

function draw() {
  setData('fields', fieldsFC(store.fields, props.fieldId))
  setData('sectors', sectorsFC())
}

whenReady((m) => {
  setData('field-labels', fieldLabelsFC(store.fields))
  setData('zones', zonesFC(store.zones))
  new maplibregl.Marker({ element: siteMarkerEl('ДОЗАПРАВКА · Т-03', 'refill'), anchor: 'left', offset: [-10, 0] }).setLngLat(store.refillPoint.pos).addTo(m)
  new maplibregl.Marker({ element: siteMarkerEl('БАЗА-1', 'base'), anchor: 'left', offset: [-11, 0] }).setLngLat(store.base.pos).addTo(m)
  m.on('click', 'fields-fill', (e) => {
    const id = e.features?.[0]?.properties?.id as string | undefined
    if (id) emit('selectField', id)
  })
  m.on('mouseenter', 'fields-fill', () => (m.getCanvas().style.cursor = 'pointer'))
  m.on('mouseleave', 'fields-fill', () => (m.getCanvas().style.cursor = ''))
  draw()
})

watch(() => [props.lanes, props.selectedLane, props.fieldId], () => whenReady(draw))
watch(
  () => props.fieldId,
  () => fit(field().polygon, 80),
)
</script>

<template>
  <div class="plan-map">
    <div ref="el" class="plan-map__canvas" role="region" aria-label="План проходів по полю"></div>
    <div class="plan-map__tr">
      <button class="icon-btn" aria-label="Збільшити" @click="zoomIn"><IconPlus :size="16" /></button>
      <button class="icon-btn" aria-label="Зменшити" @click="zoomOut"><IconMinus :size="16" /></button>
      <button class="icon-btn" aria-label="Показати поле повністю" @click="fit(field().polygon, 80)"><IconFocus2 :size="16" /></button>
    </div>
    <slot />
    <span class="plan-map__attrib">© OpenStreetMap · OpenFreeMap</span>
  </div>
</template>

<style scoped>
.plan-map {
  position: relative;
  background: var(--c-map);
  overflow: hidden;
}
.plan-map__canvas {
  position: absolute;
  inset: 0;
}
.plan-map__attrib {
  position: absolute;
  z-index: 2;
  right: 12px;
  bottom: 2px;
  font-size: 10px;
  color: var(--c-text-3);
}
.plan-map__tr {
  position: absolute;
  z-index: 2;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>
