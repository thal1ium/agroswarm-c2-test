/** MapLibre layer specs of the weather overlay (pure data, validated in tests). */
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl'
import { BAND_COLORS, BAND_OPACITY } from '../presets'
import type { LayerId } from '../store'

export const SOURCES = ['wx-bands', 'wx-hail', 'wx-hazard', 'wx-front', 'wx-isochrones', 'wx-lightning', 'wx-track', 'wx-tornado', 'wx-forecast'] as const

export type LayerGroup = LayerId | 'always' | 'track'

/** Which toggle hides a layer (W1 + W5); tornado path, vortex and hurricane eye always stay visible. */
export const LAYER_GROUP: Record<string, LayerGroup> = {
  'wx-bands': 'radar',
  'wx-hail': 'radar',
  'wx-front-line': 'radar',
  'wx-front-teeth': 'radar',
  'wx-hazard': 'motion',
  'wx-iso-line': 'motion',
  'wx-iso-label': 'motion',
  'wx-tornado-forecast': 'motion',
  'wx-track-fill': 'always',
  'wx-track-line': 'always',
  'wx-vortex': 'always',
  'wx-lightning': 'lightning',
  'wx-cone-fill': 'track',
  'wx-cone-line': 'track',
  'wx-path': 'track',
  'wx-cat-ring': 'track',
  'wx-cat': 'track',
  'wx-cat-label': 'track',
  'wx-cat-time': 'track',
  'wx-eye': 'always',
}

/** Track, cone and category markers go on top of the other weather layers (no beforeId). */
export const TOP_LAYERS = new Set(['wx-cone-fill', 'wx-cone-line', 'wx-path', 'wx-cat-ring', 'wx-cat', 'wx-cat-label', 'wx-cat-time', 'wx-eye'])

const RED = '#F25C54'
const AMBER = '#F5A524'

export function weatherLayers(visible: (id: string) => boolean): LayerSpecification[] {
  const vis = (id: string) => ({ visibility: visible(id) ? ('visible' as const) : ('none' as const) })
  const lvl: ExpressionSpecification = ['get', 'level']
  const isArrow: ExpressionSpecification = ['==', ['get', 'kind'], 'arrow']
  const past: ExpressionSpecification = ['==', ['get', 'past'], true]
  const dot: ExpressionSpecification = ['==', ['get', 'dot'], true]
  return [
    {
      id: 'wx-bands', type: 'fill', source: 'wx-bands', layout: vis('wx-bands'),
      paint: {
        'fill-color': ['match', lvl, 0, BAND_COLORS[0], 1, BAND_COLORS[1], 2, BAND_COLORS[2], BAND_COLORS[3]],
        'fill-opacity': ['*', ['match', lvl, 0, BAND_OPACITY[0], 1, BAND_OPACITY[1], 2, BAND_OPACITY[2], BAND_OPACITY[3]], ['coalesce', ['get', 'k'], 1]],
      },
    },
    { id: 'wx-hail', type: 'fill', source: 'wx-hail', layout: vis('wx-hail'), paint: { 'fill-pattern': 'wx-hail' } },
    { id: 'wx-track-fill', type: 'fill', source: 'wx-track', layout: vis('wx-track-fill'), paint: { 'fill-color': RED, 'fill-opacity': 0.25 } },
    { id: 'wx-track-line', type: 'line', source: 'wx-track', layout: vis('wx-track-line'), paint: { 'line-color': RED, 'line-width': 1.2, 'line-opacity': 0.9 } },
    {
      id: 'wx-tornado-forecast', type: 'line', source: 'wx-tornado', filter: ['==', ['get', 'kind'], 'forecast'], layout: vis('wx-tornado-forecast'),
      paint: { 'line-color': RED, 'line-width': 1.2, 'line-dasharray': [3, 3] },
    },
    {
      id: 'wx-hazard', type: 'line', source: 'wx-hazard', layout: vis('wx-hazard'),
      paint: { 'line-color': AMBER, 'line-width': 1, 'line-opacity': 0.55, 'line-dasharray': [1, 3] },
    },
    {
      id: 'wx-front-line', type: 'line', source: 'wx-front', filter: ['==', ['geometry-type'], 'LineString'], layout: { ...vis('wx-front-line'), 'line-cap': 'butt' },
      paint: { 'line-color': AMBER, 'line-width': 2, 'line-dasharray': [4, 2.5] },
    },
    {
      id: 'wx-front-teeth', type: 'symbol', source: 'wx-front', filter: ['==', ['geometry-type'], 'Point'],
      layout: { ...vis('wx-front-teeth'), 'icon-image': 'wx-tooth', 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-offset': [0, -5] },
    },
    {
      id: 'wx-iso-line', type: 'line', source: 'wx-isochrones', filter: ['==', ['geometry-type'], 'LineString'], layout: vis('wx-iso-line'),
      paint: {
        'line-color': '#F0F2F5',
        'line-opacity': ['case', isArrow, 0.9, 0.45],
        'line-width': ['case', isArrow, 1.5, 1],
        'line-dasharray': ['case', isArrow, ['literal', [1, 0]], ['literal', [2, 4]]],
      },
    },
    {
      id: 'wx-iso-label', type: 'symbol', source: 'wx-isochrones', filter: ['==', ['geometry-type'], 'Point'],
      layout: { ...vis('wx-iso-label'), 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'left', 'text-offset': [0.5, 0], 'text-allow-overlap': true },
      paint: { 'text-color': '#F0F2F5', 'text-halo-color': '#171B21', 'text-halo-width': 1.8 },
    },
    {
      id: 'wx-lightning', type: 'symbol', source: 'wx-lightning', layout: { ...vis('wx-lightning'), 'icon-image': 'wx-bolt', 'icon-allow-overlap': true },
      paint: { 'icon-opacity': ['max', 0.35, ['-', 1, ['*', 0.65, ['get', 'age']]]] },
    },
    {
      id: 'wx-vortex', type: 'symbol', source: 'wx-tornado', filter: ['==', ['get', 'kind'], 'vortex'],
      layout: { ...vis('wx-vortex'), 'icon-image': 'wx-vortex', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    },
    // ── W5: forecast track, cone and category markers ──
    {
      id: 'wx-cone-fill', type: 'fill', source: 'wx-forecast', filter: ['==', ['get', 'kind'], 'cone'], layout: vis('wx-cone-fill'),
      paint: { 'fill-color': '#F0F2F5', 'fill-opacity': 0.05 },
    },
    {
      id: 'wx-cone-line', type: 'line', source: 'wx-forecast', filter: ['==', ['get', 'kind'], 'cone'], layout: vis('wx-cone-line'),
      paint: { 'line-color': '#F0F2F5', 'line-opacity': 0.75, 'line-width': 1.2, 'line-dasharray': [4, 3] },
    },
    {
      id: 'wx-path', type: 'line', source: 'wx-forecast', filter: ['==', ['get', 'kind'], 'path'], layout: { ...vis('wx-path'), 'line-join': 'round' },
      paint: { 'line-color': '#F0F2F5', 'line-opacity': ['case', past, 0.45, 1], 'line-width': 1.5 },
    },
    {
      id: 'wx-cat-ring', type: 'circle', source: 'wx-forecast', filter: ['all', ['==', ['get', 'kind'], 'cat'], ['get', 'hits']], layout: vis('wx-cat-ring'),
      paint: { 'circle-radius': ['case', dot, 8, 15], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': RED, 'circle-stroke-width': 2 },
    },
    {
      id: 'wx-cat', type: 'circle', source: 'wx-forecast', filter: ['==', ['get', 'kind'], 'cat'], layout: vis('wx-cat'),
      paint: {
        'circle-radius': ['case', dot, 4, 11],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#171B21',
        'circle-stroke-width': 1.5,
        'circle-opacity': ['case', past, 0.55, 1],
        'circle-stroke-opacity': ['case', past, 0.55, 1],
      },
    },
    {
      id: 'wx-cat-label', type: 'symbol', source: 'wx-forecast', filter: ['all', ['==', ['get', 'kind'], 'cat'], ['!', dot]],
      layout: { ...vis('wx-cat-label'), 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': ['case', ['>', ['length', ['get', 'label']], 2], 8, 10], 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': ['get', 'ink'], 'text-opacity': ['case', past, 0.6, 1] },
    },
    {
      id: 'wx-cat-time', type: 'symbol', source: 'wx-forecast', filter: ['all', ['==', ['get', 'kind'], 'cat'], ['!', past]],
      layout: { ...vis('wx-cat-time'), 'text-field': ['get', 'time'], 'text-font': ['Noto Sans Regular'], 'text-size': 10, 'text-anchor': 'left', 'text-offset': [1.5, 0], 'text-allow-overlap': false },
      paint: { 'text-color': '#C3CAD3', 'text-halo-color': '#171B21', 'text-halo-width': 1.4 },
    },
    {
      id: 'wx-eye', type: 'symbol', source: 'wx-forecast', filter: ['==', ['get', 'kind'], 'eye'],
      layout: { ...vis('wx-eye'), 'icon-image': 'wx-hurricane', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    },
  ]
}
