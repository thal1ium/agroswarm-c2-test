import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import { onBeforeUnmount, onMounted, shallowRef, type Ref } from 'vue'
import { boundsOf, centroid, circlePolygon, polygonAreaHa } from '@/lib/geo'
import type { Field, LngLat, NoFlyZone } from '@/types'
import { darkStyle } from './darkStyle'

export type FC = FeatureCollection

export const emptyFC = (): FC => ({ type: 'FeatureCollection', features: [] })

export const linesFC = (lines: LngLat[][], props: Record<string, unknown> = {}): FC => ({
  type: 'FeatureCollection',
  features: lines.map((coordinates, i) => ({ type: 'Feature', properties: { i, ...props }, geometry: { type: 'LineString', coordinates } })),
})

export function fieldsFC(fields: Field[], selectedId?: string): FC {
  return {
    type: 'FeatureCollection',
    features: fields.map((f) => ({
      type: 'Feature',
      id: f.id,
      properties: { id: f.id, selected: f.id === selectedId, label: `${f.name} · ${polygonAreaHa(f.polygon).toFixed(1)} га\n${f.crop}` },
      geometry: { type: 'Polygon', coordinates: [[...f.polygon, f.polygon[0]]] },
    })),
  }
}

export function fieldLabelsFC(fields: Field[]): FC {
  return {
    type: 'FeatureCollection',
    features: fields.map((f) => ({
      type: 'Feature',
      properties: { label: `${f.name} · ${polygonAreaHa(f.polygon).toFixed(1)} га · ${f.crop.toLowerCase()}` },
      geometry: { type: 'Point', coordinates: centroid(f.polygon) },
    })),
  }
}

export function zonesFC(zones: NoFlyZone[]): FC {
  return {
    type: 'FeatureCollection',
    features: zones.flatMap((z) => [
      { type: 'Feature', properties: { kind: 'core', name: z.name }, geometry: { type: 'Polygon', coordinates: [circlePolygon(z.center, z.radiusM)] } },
      { type: 'Feature', properties: { kind: 'buffer', name: z.name }, geometry: { type: 'Polygon', coordinates: [circlePolygon(z.center, z.radiusM + z.bufferM)] } },
    ]) as Feature[],
  }
}

const ACCENT = '#a8e33a'
const WARNING = '#f5a524'
const CRITICAL = '#f25c54'

/** Adds the operational overlay (fields, zones, coverage, routes) on top of the basemap. */
function addOverlay(map: MLMap) {
  const src = (id: string) => map.addSource(id, { type: 'geojson', data: emptyFC() })
  ;['fields', 'field-labels', 'zones', 'planned', 'done', 'routes', 'sectors'].forEach(src)

  map.addLayer({ id: 'fields-fill', type: 'fill', source: 'fields', paint: { 'fill-color': '#4a525c', 'fill-opacity': 0.75 } })
  map.addLayer({
    id: 'fields-line',
    type: 'line',
    source: 'fields',
    paint: {
      'line-color': ['case', ['get', 'selected'], '#e6e9ed', '#76808d'],
      'line-width': ['case', ['get', 'selected'], 1.6, 1.1],
    },
  })
  map.addLayer({
    id: 'planned',
    type: 'line',
    source: 'planned',
    paint: { 'line-color': '#7a8491', 'line-width': 1, 'line-dasharray': [2, 3] },
  })
  map.addLayer({
    id: 'sectors',
    type: 'line',
    source: 'sectors',
    paint: {
      'line-color': ['case', ['get', 'selected'], ACCENT, '#98a2ae'],
      'line-opacity': ['case', ['get', 'selected'], 0.75, 0.6],
      'line-width': ['interpolate', ['exponential', 2], ['zoom'], 13, 0.6, 15, 1.4, 17, 4],
    },
  })
  map.addLayer({
    id: 'done',
    type: 'line',
    source: 'done',
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: {
      'line-color': ACCENT,
      'line-opacity': 0.5,
      'line-width': ['interpolate', ['exponential', 2], ['zoom'], 13, 0.8, 15, 2.4, 17, 9.5],
    },
  })
  map.addLayer({
    id: 'zones-fill',
    type: 'fill',
    source: 'zones',
    filter: ['==', ['get', 'kind'], 'core'],
    paint: { 'fill-color': CRITICAL, 'fill-opacity': 0.12 },
  })
  map.addLayer({
    id: 'zones-line',
    type: 'line',
    source: 'zones',
    paint: {
      'line-color': CRITICAL,
      'line-opacity': ['case', ['==', ['get', 'kind'], 'core'], 0.9, 0.45],
      'line-width': 1.2,
      'line-dasharray': ['case', ['==', ['get', 'kind'], 'core'], ['literal', [3, 3]], ['literal', [1, 4]]],
    },
  })
  map.addLayer({
    id: 'routes',
    type: 'line',
    source: 'routes',
    paint: { 'line-color': WARNING, 'line-width': 1.2, 'line-dasharray': [3, 3] },
  })
  map.addLayer({
    id: 'field-labels',
    type: 'symbol',
    source: 'field-labels',
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-allow-overlap': false },
    paint: { 'text-color': '#c3cad3', 'text-halo-color': '#2a3038', 'text-halo-width': 1.4 },
  })
}

export function useMap(container: Ref<HTMLElement | null>, fitTo: () => LngLat[]) {
  const map = shallowRef<MLMap | null>(null)
  const ready = shallowRef(false)
  let onReady: Array<(m: MLMap) => void> = []

  onMounted(() => {
    if (!container.value) return
    const m = new maplibregl.Map({
      container: container.value,
      style: darkStyle,
      bounds: boundsOf(fitTo()),
      fitBoundsOptions: { padding: 48 },
      attributionControl: false, // rendered by MapLegend / PlanMap so floating panels never hide it
      dragRotate: false,
      pitchWithRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    m.once('style.load', () => {
      addOverlay(m)
      ready.value = true
      onReady.forEach((fn) => fn(m))
      onReady = []
    })
    map.value = m
  })

  onBeforeUnmount(() => map.value?.remove())

  function whenReady(fn: (m: MLMap) => void) {
    if (ready.value && map.value) fn(map.value)
    else onReady.push(fn)
  }

  function setData(source: string, data: FC) {
    const s = map.value?.getSource(source) as GeoJSONSource | undefined
    s?.setData(data)
  }

  const zoomIn = () => map.value?.zoomIn()
  const zoomOut = () => map.value?.zoomOut()
  type Pad = number | { top: number; bottom: number; left: number; right: number }
  const fit = (pts: LngLat[], padding: Pad = 64, duration = 400) => map.value?.fitBounds(boundsOf(pts), { padding, duration })

  return { map, ready, whenReady, setData, zoomIn, zoomOut, fit }
}
